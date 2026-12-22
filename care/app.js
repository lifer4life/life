'use strict';
/* Geschenke – the whole app (vanilla JS, builds its own DOM).
   Data lives only on this device: localStorage key 'geschenke.v1'. Backups: only via the Life launcher's Backup tile. */

const KEY = 'geschenke.v1';
const OCCASIONS = ['Weihnachten','Geburtstag','Valentinstag','Jahrestag','Ostern','Muttertag','Vatertag','Sonstiges'];
const KINDS = {geschenk:'Geschenk', aktivitaet:'Aktivität', gutschein:'Gutschein'};
const STATUS = ['idee','geplant','gekauft','verpackt','verschenkt'];
const STATUS_L = {idee:'Idee', geplant:'Geplant', gekauft:'Gekauft', verpackt:'Verpackt', verschenkt:'Verschenkt'};
// ready for the day = packed or already given (Demnächst greys the person out)
const READY = st => st === 'verpackt' || st === 'verschenkt';
// an idea = no date and not given yet: it belongs to the person only, in every year (e.year is kept but not shown)
const isIdea = e => !e.date && e.status !== 'verschenkt';
const MONTHS = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const WD = ['So','Mo','Di','Mi','Do','Fr','Sa'];

// ---------- helpers ----------
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => isoOf(new Date());
const fmt = iso => { if(!iso) return ''; const [y,m,d] = iso.split('-'); return `${d}.${m}.${y}`; };
const dateObj = iso => new Date(iso + 'T12:00');
const days = iso => Math.round((dateObj(iso) - dateObj(today())) / 864e5);
const rel = n => n===0 ? 'heute' : n===1 ? 'morgen' : n===-1 ? 'gestern' : n>0 ? `in ${n} Tagen` : `vor ${-n} Tagen`;
const chf = n => 'CHF ' + Number(n).toLocaleString('de-CH', {minimumFractionDigits: n%1 ? 2 : 0, maximumFractionDigits: 2});
const hue = s => { let h = 0; for(const c of String(s)) h = (h*31 + c.charCodeAt(0)) % 360; return h; };
const initials = n => String(n).trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';

// ---------- state ----------
function defaultState(){
  return { v:1, people:[], entries:[], advents:[],
    settings:{ lock:false, credId:null, pinHash:null, lockAfter:60 },
    meta:{ changedAt:0 } };
}
// names and one-line fields: no leading/trailing spaces, no double spaces. Two people may not have the same name
// (compared without case: "anna" = "Anna").
const clean1 = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const cleanText = v => String(v ?? '').replace(/\r/g, '').split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const nameKey = v => clean1(v).toLocaleLowerCase('de');
const personByName = (name, exceptId) => S.people.find(p => p.id !== exceptId && nameKey(p.name) === nameKey(name));
const NAME_MAX = 40, TITLE_MAX = 80;
// merge people with the same name (keeps the first; birthday and notes are combined, entries and calendars move over)
function dedupePeople(s){
  const byKey = new Map(), gone = new Map(); let n = 0;
  for(const p of s.people){
    const k = nameKey(p.name), keep = byKey.get(k);
    if(!keep){ byKey.set(k, p); continue; }
    keep.birthday = keep.birthday || p.birthday;
    if(p.note && !keep.note.includes(p.note)) keep.note = [keep.note, p.note].filter(Boolean).join('\n');
    keep.updated = Math.max(+keep.updated || 0, +p.updated || 0) || keep.updated;
    gone.set(p.id, keep.id); n++;
  }
  if(!n) return 0;
  s.people = s.people.filter(p => !gone.has(p.id));
  s.entries.forEach(e => { if(gone.has(e.personId)) e.personId = gone.get(e.personId); });
  s.advents.forEach(a => { if(gone.has(a.personId)) a.personId = gone.get(a.personId); });
  return n;
}
function migrate(d){
  const b = defaultState();
  if(!d || typeof d !== 'object') return b;
  const s = {...b, ...d};
  s.settings = {...b.settings, ...(d.settings||{})};
  s.meta = {...b.meta, ...(d.meta||{})};
  // Life: backup, restore and export live only in the Life launcher's Backup tile; old own-backup fields are dropped
  delete s.settings.shortcut; for(const k of ['backupAt','backupToken','backupSavedAt','backupCheckedToken','backupVerified']) delete s.meta[k];
  for(const k of ['people','entries','advents']) if(!Array.isArray(s[k])) s[k] = [];
  s.people.forEach(p => { p.name = clean1(p.name) || 'Ohne Name'; p.note = p.note || ''; p.birthday = p.birthday || null; delete p.contact; });
  s.entries.forEach(e => {
    e.parts = Array.isArray(e.parts) ? e.parts : [];
    e.kind = KINDS[e.kind] ? e.kind : 'geschenk';
    e.status = STATUS.includes(e.status) ? e.status : 'idee';
    e.year = +e.year || (e.date ? +e.date.slice(0,4) : new Date().getFullYear());
    e.personId = e.personId || null; e.date = e.date || null;
    e.title = e.title || ''; e.note = e.note || ''; e.link = e.link || ''; e.occasion = e.occasion || '';
  });
  s.advents.forEach(a => {
    const old = Array.isArray(a.slots) ? a.slots : [];
    a.slots = Array.from({length:24}, (_, i) => ({text:'', done:false, ...(old[i]||{})}));
    a.title = a.title || 'Adventskalender'; a.personId = a.personId || null;
  });
  s.dayOrder = s.dayOrder && typeof s.dayOrder === 'object' && !Array.isArray(s.dayOrder) ? s.dayOrder : {}; // date -> [personId] order in Demnächst
  s._merged = dedupePeople(s);
  s.v = 1;
  return s;
}
function load(){ try{ return migrate(JSON.parse(localStorage.getItem(KEY))); }catch(e){ return defaultState(); } }
let S = load();
if(S._merged){ const n = S._merged; delete S._merged; persist(); setTimeout(() => toast(`${n} doppelte ${n === 1 ? 'Person' : 'Personen'} zusammengeführt`), 900); } else delete S._merged;
if(!window.DEMO_NOTES){ try{ const raw = JSON.parse(localStorage.getItem(KEY)||'null'); if(raw && (raw.settings?.shortcut || raw.meta?.backupAt != null || raw.meta?.backupToken != null)) localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){} } // drop old own-backup fields for good
function persist(){ if(window.DEMO_NOTES) return; try{ localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){ toast('Speichern fehlgeschlagen: ' + e.message); } }
function save(){ S.meta.changedAt = Date.now(); persist(); }

const person = id => S.people.find(p => p.id === id);
const entry = id => S.entries.find(e => e.id === id);
const advent = id => S.advents.find(a => a.id === id);
const pname = id => id ? (person(id)?.name || '?') : 'Ideen-Pool';
const sortedPeople = () => [...S.people].sort((a, b) => a.name.localeCompare(b.name, 'de'));
const byDate = (a, b) => (a.date||'9999').localeCompare(b.date||'9999') || a.title.localeCompare(b.title, 'de');

function occasionDate(occ, year, pid){
  if(occ === 'Weihnachten') return `${year}-12-24`;
  if(occ === 'Valentinstag') return `${year}-02-14`;
  if(occ === 'Geburtstag'){ const p = person(pid); if(p?.birthday) return `${year}-${p.birthday.slice(5)}`; }
  return null;
}
function guessOccasion(iso, pid){
  if(!iso) return '';
  const md = iso.slice(5);
  if(md === '12-24' || md === '12-25') return 'Weihnachten';
  if(md === '02-14') return 'Valentinstag';
  if(person(pid)?.birthday?.slice(5) === md) return 'Geburtstag';
  return '';
}
// Birthdays that have no entry on that day yet (shown as reminders in the calendar)
function birthdayStubs(year){
  const out = [];
  for(const p of S.people){
    if(!p.birthday) continue;
    const d = `${year}-${p.birthday.slice(5)}`;
    if(!S.entries.some(e => e.personId === p.id && e.date === d)) out.push({stub:true, personId:p.id, date:d, title:'', occasion:'Geburtstag'});
  }
  return out;
}

// ---------- UI state + skeleton ----------
const U = { tab:'kalender', year:new Date().getFullYear(), person:null, q:'' };
const L = { locked:false, hiddenAt:0 };

const ICON = {
  personen:'<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.6.2 4.3 1.9 5 4.6"/></svg>',
  kalender:'<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  ideen:'<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>',
  advent:'<svg viewBox="0 0 24 24"><path d="M12 2.8l2.6 5.5 6 .8-4.4 4.1 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.1l6-.8z"/></svg>',
  mehr:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>',
  gift:'<svg viewBox="0 0 24 24"><rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8M12 8.5v12M12 8.5C10.5 4 6 4.5 7.5 7.2 8.3 8.4 12 8.5 12 8.5zM12 8.5c1.5-4.5 6-4 4.5-1.3-.8 1.2-4.5 1.3-4.5 1.3z"/></svg>',
  face:'<svg viewBox="0 0 24 24"><path d="M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16M8.5 9v1.5M15.5 9v1.5M12 9v4.5h-1M9 16.5c1.8 1.4 4.2 1.4 6 0"/></svg>',
};
const TABS = [['kalender','Kalender'],['personen','Personen'],['ideen','Ideen'],['advent','Advent'],['mehr','Mehr']];

document.body.insertAdjacentHTML('beforeend', `
<div id="app">
  <header id="top">
    <div class="brand"><span class="logo">${ICON.gift}</span><h1>Geschenke</h1></div>
    <div class="yearsw"><button data-act="yearPrev" aria-label="Vorheriges Jahr">‹</button><span id="yearLbl"></span><button data-act="yearNext" aria-label="Nächstes Jahr">›</button></div>
  </header>
  <main id="view"></main>
  <button id="fab" data-act="newEntry" aria-label="Neuer Eintrag"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
  <nav id="tabs">${TABS.map(([k,l]) => `<button data-act="tab" data-tab="${k}">${ICON[k]}<span>${l}</span></button>`).join('')}</nav>
</div>
<div id="sheetWrap" hidden><div class="scrim" data-act="closeSheet"></div><div class="sheet" id="sheet" role="dialog"></div></div>
<div id="lock" hidden></div>

<div id="toast"></div>`);

let toastT;
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
function onUpdateReady(){ toast('Update bereit – App neu öffnen'); }

// ---------- render ----------
function render(){
  if(L.locked) return;
  $('#yearLbl').textContent = U.year;
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === U.tab));
  $('#fab').hidden = U.tab === 'mehr';
  $('#top .yearsw').style.visibility = U.tab === 'mehr' ? 'hidden' : '';
  const v = $('#view');
  v.innerHTML = U.tab === 'personen' ? (U.person && person(U.person) ? viewPerson(person(U.person)) : viewPeople())
    : U.tab === 'kalender' ? viewCalendar()
    : U.tab === 'ideen' ? viewIdeas()
    : U.tab === 'advent' ? viewAdvent()
    : viewMore();
  if(U.tab === 'ideen') renderIdeaList();
}

function statusDots(list){
  // Green only once everything of that year is given: no open gift and no upcoming date without a gift
  const done = list.some(e => e.title) && list.every(e => e.title ? e.status === 'verschenkt' : !e.date || e.date < today());
  if(done) return `<span class="mini st-verschenkt">✓ Alles verschenkt</span>`;
  const c = {}; list.forEach(e => { if(e.title && e.status !== 'verschenkt') c[e.status] = (c[e.status]||0) + 1; });
  return STATUS.filter(s => c[s]).map(s => `<span class="mini st-${s}">${c[s]} ${STATUS_L[s]}</span>`).join('');
}
const sum = list => list.reduce((t, e) => t + (+e.price || 0), 0);

function entryHtml(e, opt={}){
  const parts = e.parts.length ? `<ul class="parts">${e.parts.map(p => `<li><button class="chk ${p.done?'on':''}" data-act="togglePart" data-id="${e.id}" data-part="${p.id}" aria-label="erledigt"></button><span class="${p.done?'done':''}">${esc(p.title)}</span></li>`).join('')}</ul>` : '';
  const meta = [
    opt.who ? `<span>${esc(pname(e.personId))}${opt.year ? ' · ' + e.year : ''}</span>` : '',
    e.price ? `<span>${chf(e.price)}</span>` : '',
    e.link ? `<a href="${esc(e.link)}" target="_blank" rel="noopener">Link ↗</a>` : '',
    e.note ? `<span class="note">${esc(e.note)}</span>` : '',
  ].filter(Boolean).join('');
  return `<div class="entry st-${e.status}" data-act="editEntry" data-id="${e.id}">
    <div class="ehead">
      ${e.kind !== 'geschenk' ? `<span class="kind k-${e.kind}">${KINDS[e.kind]}</span>` : ''}
      <span class="etitle">${e.title ? esc(e.title) : '<i>Noch nichts geplant</i>'}</span>
      ${e.title ? `<button class="chip st-${e.status}" data-act="cycleStatus" data-id="${e.id}">${STATUS_L[e.status]}</button>` : ''}
    </div>${parts}${meta ? `<div class="emeta">${meta}</div>` : ''}</div>`;
}

// Next birthday from today (this year or next), with the age the person turns
function nextBirthday(p){
  if(!p.birthday) return null;
  const t = today(), md = p.birthday.slice(5), y = +t.slice(0,4);
  const date = `${y}-${md}` >= t ? `${y}-${md}` : `${y+1}-${md}`;
  const by = +p.birthday.slice(0,4);
  return {date, age: by > 1900 ? +date.slice(0,4) - by : null};
}
const bdayText = b => { const d = dateObj(b.date); return `🎂 ${d.getDate()}. ${MONTHS[d.getMonth()]} · ${rel(days(b.date))}${b.age ? ` · wird ${b.age}` : ''}`; };

function viewPeople(){
  if(!S.people.length) return `<div class="empty">
      <div class="emptyart">${ICON.gift}</div>
      <h2>Noch keine Personen</h2><p>Leg die Leute an, die du beschenkst, oder übernimm deine bisherigen Notizen.</p>
      <button class="primary" data-act="newPerson">Person hinzufügen</button>
      <button class="ghost" data-act="importJson">Alte Geschenke-Datei (.json) importieren</button>
      <button class="ghost" data-act="importNotes">Aus Notizen importieren</button></div>`;
  const t = today();
  const cards = S.people.map(p => {
    const list = S.entries.filter(e => e.personId === p.id && (isIdea(e) || e.year === U.year));
    const next = list.filter(e => e.date && e.date >= t).sort(byDate)[0] || null;
    const b = nextBirthday(p);
    const sortKey = [next?.date, b?.date].filter(Boolean).sort()[0] || '9999';
    return {p, list, next, b, sortKey};
  }).sort((a, b) => a.sortKey.localeCompare(b.sortKey) || a.p.name.localeCompare(b.p.name, 'de'));

  return `<div class="sechead"><h3 class="sec">Personen · ${U.year}</h3><button class="link" data-act="newPerson">+ Person</button></div>
    <div class="people">${cards.map(({p, list, next, b}) => {
      const s = sum(list);
      const occ = next ? (next.occasion || guessOccasion(next.date, p.id) || 'Termin') : '';
      const lines = [
        b ? bdayText(b) : '',
        next && next.date !== b?.date ? `Nächstes: ${fmt(next.date).slice(0,6)} · ${occ}` : '',
        !b && !next ? (list.length ? `${list.length} Einträge ${U.year}` : 'Noch nichts für ' + U.year) : '',
      ].filter(Boolean);
      return `<button class="pcard" data-act="openPerson" data-id="${p.id}">
        <span class="av" style="--h:${hue(p.name)}">${esc(initials(p.name))}</span>
        <span class="pmain"><b>${esc(p.name)}</b>${lines.map(l => `<small>${esc(l)}</small>`).join('')}<span class="dots">${statusDots(list)}</span></span>
        <span class="pside">${s ? `<small>${chf(s)}</small>` : ''}<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span></button>`; }).join('')}</div>`;
}

function viewPerson(p){
  const mine = S.entries.filter(e => e.personId === p.id);
  const ideas = mine.filter(isIdea).sort(byDate);
  const yearList = mine.filter(e => e.year === U.year && !isIdea(e));
  const dated = yearList.filter(e => e.date).sort(byDate);
  const undatedGiven = yearList.filter(e => !e.date); // given gifts without a date (old imports) stay with their year
  const groups = new Map();
  dated.forEach(e => { if(!groups.has(e.date)) groups.set(e.date, []); groups.get(e.date).push(e); });
  const bday = p.birthday ? `${U.year}-${p.birthday.slice(5)}` : null;
  if(bday && !groups.has(bday)) groups.set(bday, []);
  const dates = [...groups.keys()].sort();
  // this year: days already over are folded away (other years show everything, you went there on purpose)
  const fold = U.year === new Date().getFullYear(), upcoming = fold ? dates.filter(d => days(d) >= 0) : dates, gone = fold ? dates.filter(d => days(d) < 0) : [];
  const dateGroup = d => {
    const list = groups.get(d), occ = list.find(e => e.occasion)?.occasion || guessOccasion(d, p.id), n = days(d);
    return `<div class="dgroup ${n < 0 ? 'past' : ''}"><div class="dhead"><b>${fmt(d)}</b><span>${esc(occ)}</span><small>${rel(n)}</small>
      <button class="link" data-act="newEntry" data-person="${p.id}" data-date="${d}">+</button></div>
      ${list.length ? list.map(e => entryHtml(e)).join('') : `<div class="entry ghostentry" data-act="newEntry" data-person="${p.id}" data-date="${d}"><i>Noch nichts geplant – tippen zum Eintragen</i></div>`}</div>`; };
  const past = mine.filter(e => e.year !== U.year && !isIdea(e)).sort((a, b) => b.year - a.year || byDate(a, b));
  const pastYears = [...new Set(past.map(e => e.year))];
  const s = sum(yearList);
  const b = nextBirthday(p);

  return `<button class="back" data-act="closePerson"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>Personen</button>
    <div class="phead">
      <span class="av big" style="--h:${hue(p.name)}">${esc(initials(p.name))}</span>
      <div><h2>${esc(p.name)}</h2>${s ? `<small>${chf(s)} in ${U.year}</small>` : ''}</div>
      <button class="ghost sm" data-act="editPerson" data-id="${p.id}">Bearbeiten</button>
    </div>
    <div class="pinfo">
      ${b ? `<button class="pi" data-act="editPerson" data-id="${p.id}"><span>${esc(bdayText(b))}</span><small>${fmtTyped(p.birthday)}</small></button>`
          : `<button class="pi add" data-act="editPerson" data-id="${p.id}" data-focus="birthday">🎂 Geburtstag eintragen</button>`}
    </div>
    ${p.note ? `<div class="pnote">${esc(p.note)}</div>` : ''}
    ${upcoming.map(dateGroup).join('')}
    <div class="dgroup"><div class="dhead"><b>Ideen</b><span>ohne Datum · für jedes Jahr</span><button class="link" data-act="newEntry" data-person="${p.id}">+</button></div>
      ${ideas.length ? ideas.map(e => entryHtml(e)).join('') : `<div class="entry ghostentry" data-act="newEntry" data-person="${p.id}"><i>Idee notieren…</i></div>`}</div>
    ${gone.length || undatedGiven.length ? `<details class="pastcal"><summary>Schon vorbei in ${U.year} (${gone.reduce((n, d) => n + groups.get(d).filter(e => e.title).length, 0) + undatedGiven.length} Geschenke)</summary>${gone.map(dateGroup).join('')}${undatedGiven.length ? `<div class="dgroup past"><div class="dhead"><b>Ohne Datum</b></div>${undatedGiven.map(e => entryHtml(e)).join('')}</div>` : ''}</details>` : ''}
    ${pastYears.length ? `<h3 class="sec">Andere Jahre</h3>${pastYears.map(y => { const ys = past.filter(e => e.year === y);
      return `<details class="pastcal yearfold"><summary>${y} · ${ys.length} ${ys.length === 1 ? 'Eintrag' : 'Einträge'}</summary><div class="dgroup"><div class="dhead"><b>${y}</b><button class="link txt" data-act="setYear" data-year="${y}">ansehen</button></div>
      ${ys.map(e => entryHtml(e)).join('')}</div></details>`; }).join('')}` : ''}`;
}

function calDays(list){
  const byDay = new Map();
  for(const x of list){ if(!byDay.has(x.date)) byDay.set(x.date, []); byDay.get(x.date).push(x); }
  let html = '', mk = '';
  for(const d of [...byDay.keys()].sort()){
    const o = dateObj(d), n = days(d);
    if(d.slice(0,7) !== mk){ mk = d.slice(0,7); html += `<h3 class="sec">${MONTHS[o.getMonth()]} ${o.getFullYear()}</h3>`; }
    const perPerson = new Map();
    byDay.get(d).forEach(x => { const k = x.advent ? 'adv' + x.advent.id : (x.personId||''); if(!perPerson.has(k)) perPerson.set(k, []); perPerson.get(k).push(x); });
    // one row per person: numbered, gifts tap to the next status; everything packed/given = greyed out and moved down
    const groups = [...perPerson.values()], people = groups.filter(xs => !xs[0].advent);
    const ready = xs => xs.some(x => x.title) && xs.every(x => !x.title || READY(x.status));
    const occOf = xs => xs.find(x => x.occasion)?.occasion || guessOccasion(d, xs[0].personId);
    const occs = new Set(people.map(occOf)), oneOcc = occs.size === 1 && [...occs][0] && (people.length > 1 || [...occs][0] !== 'Geburtstag') ? [...occs][0] : ''; // a single birthday keeps the age in its row
    const nReady = people.filter(ready).length;
    const ord = (S.dayOrder || {})[d] || [], pos = xs => { const i = ord.indexOf(xs[0].personId || ''); return i < 0 ? 1e6 : i; };
    people.sort((x, y) => ready(x) - ready(y) || pos(x) - pos(y)); // own order (drag & drop), done people always last
    const rows = people.map((xs, i) => {
      const pid = xs[0].personId, occ = occOf(xs), age = occ === 'Geburtstag' && pid ? nextBirthdayAge(person(pid), d) : null, ok = ready(xs);
      const gifts = xs.filter(x => x.title).map(x => `<button class="cgift st-${x.status}" data-act="cycleStatus" data-id="${x.id}"><span class="dot"></span><span class="gt">${esc(x.title)}</span><em>${STATUS_L[x.status]}</em></button>`).join('');
      const blank = xs.find(x => !x.title && !x.stub), real = xs.some(x => !x.stub);
      return `<div class="cperson ${ok ? 'ready' : ''}" data-pid="${pid||''}" data-date="${d}"><div class="cprow">
        <button class="cpname" data-act="${pid ? 'openPerson' : 'tab'}" data-id="${pid||''}" data-tab="ideen"><span class="cnum">${ok ? '✓' : i + 1}</span><b>${esc(pname(pid))}</b>${occ && !oneOcc ? `<span class="cocc">${occ === 'Geburtstag' ? '🎂 ' : ''}${esc(occ)}${age ? ` (${age})` : ''}</span>` : ''}</button>
        ${real ? `<button class="cx" data-act="calRemove" data-person="${pid||''}" data-date="${d}" aria-label="Von diesem Tag entfernen">✕</button>` : ''}</div>
        ${gifts || (blank ? `<button class="cgift none" data-act="editEntry" data-id="${blank.id}"><i>noch nichts geplant – tippen</i></button>`
          : `<button class="cgift none" data-act="newEntry" data-person="${pid||''}" data-date="${d}"><i>noch nichts geplant – tippen</i></button>`)}</div>`; }).join('');
    const advs = groups.filter(xs => xs[0].advent).map(xs => { const a = xs[0].advent, f = a.slots.filter(s => s.text).length;
      return `<div class="cperson ${f >= 24 ? 'ready' : ''}"><button class="cpname" data-act="tab" data-tab="advent"><span class="cnum">🗓</span><b>${esc(a.title)}</b><span class="cocc">${a.personId ? 'für ' + esc(pname(a.personId)) + ' · ' : ''}${f}/24 gefüllt</span></button></div>`; }).join('');
    const head = people.length ? `<div class="chead">${oneOcc ? `<b>${oneOcc === 'Geburtstag' ? '🎂 ' : ''}${esc(oneOcc)}</b> · ` : ''}${people.length} ${people.length === 1 ? 'Person' : 'Personen'}${people.some(xs => xs.some(x => x.title)) ? ` · <span class="${nReady === people.length ? 'okc' : ''}">${nReady}/${people.length} bereit</span>` : ''}</div>` : '';
    html += `<div class="cday ${n < 0 ? 'past' : ''} ${n === 0 ? 'today' : ''}">
      <div class="cdate"><b>${o.getDate()}</b><small>${WD[o.getDay()]}</small></div>
      <div class="citems"><div class="ctop">${head || '<div class="chead"></div>'}<div class="crel ${n >= 0 && n <= 7 ? 'soon' : ''}">${rel(n)}</div></div></div>
      <div class="crows" data-noswipe>${rows}${advs}<button class="cadd" data-act="calAddPeople" data-date="${d}">+ Person</button></div></div>`;
  }
  return html;
}
const nextBirthdayAge = (p, d) => { const by = +(p?.birthday||'').slice(0,4); return by > 1900 ? +d.slice(0,4) - by : null; };
const calItems = y => [...S.entries.filter(e => e.year === y && e.date), ...birthdayStubs(y),
  ...S.advents.filter(a => a.year === y && a.date).map(a => ({advent:a, date:a.date}))];

function viewCalendar(){
  const t = today(), cy = +t.slice(0,4);
  const empty = msg => `<div class="empty"><div class="emptyart">${ICON.kalender}</div><h2>${msg}</h2><p>Einträge mit Datum, Geburtstage und Adventskalender erscheinen hier.</p></div>`;
  if(U.year !== cy){
    const list = calItems(U.year);
    return `<h2 class="ptitle">Kalender ${U.year}</h2>` + (list.length ? calDays(list) : empty(`Keine Termine ${U.year}`));
  }
  // current year: the next 12 months from today, what is already past this year folded below
  const end = isoOf(new Date(Date.now() + 365 * 864e5));
  const next = [...calItems(cy), ...calItems(cy + 1)].filter(x => x.date >= t && x.date <= end);
  const past = calItems(cy).filter(x => x.date < t);
  return `<h2 class="ptitle">Demnächst</h2>` + (next.length ? calDays(next) : empty('Nichts geplant'))
    + (past.length ? `<details class="pastcal"><summary>Schon vorbei in ${cy} (${new Set(past.map(x => x.date)).size} Tage)</summary>${calDays(past)}</details>` : '');
}

function viewIdeas(){
  return `<div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>
      <input id="q" type="search" placeholder="Alle Jahre durchsuchen…" value="${esc(U.q)}" autocomplete="off"></div>
    <div id="ideaList"></div>`;
}
function renderIdeaList(){
  const box = $('#ideaList'); if(!box) return;
  const q = U.q.trim().toLowerCase();
  if(q){
    const hits = S.entries.filter(e => [e.title, e.note, pname(e.personId), ...e.parts.map(p => p.title)].join(' ').toLowerCase().includes(q))
      .sort((a, b) => b.year - a.year || byDate(a, b));
    box.innerHTML = hits.length ? `<h3 class="sec">${hits.length} Treffer</h3>` + hits.map(e => entryHtml(e, {who:true, year:true})).join('') : `<p class="muted center">Nichts gefunden.</p>`;
    return;
  }
  const pool = S.entries.filter(e => !e.personId && e.status !== 'verschenkt').sort(byDate);
  const ideas = S.entries.filter(e => e.personId && isIdea(e) && e.title);
  const byP = new Map(); ideas.forEach(e => { if(!byP.has(e.personId)) byP.set(e.personId, []); byP.get(e.personId).push(e); });
  box.innerHTML = `<div class="sechead"><h3 class="sec">Ideen-Pool</h3><button class="link" data-act="newEntry" data-pool="1">+ Idee</button></div>
    <p class="muted small">Ideen, die noch niemandem zugeordnet sind. Tippen → Person wählen.</p>
    ${pool.length ? pool.map(e => entryHtml(e)).join('') : `<div class="entry ghostentry" data-act="newEntry" data-pool="1"><i>Spontane Idee festhalten…</i></div>`}
    ${[...byP.entries()].sort((a, b) => pname(a[0]).localeCompare(pname(b[0]), 'de')).map(([pid, list]) =>
      `<div class="sechead"><h3 class="sec">${esc(pname(pid))}</h3><button class="link" data-act="openPerson" data-id="${pid}">öffnen</button></div>${list.sort(byDate).map(e => entryHtml(e)).join('')}`).join('')}`;
}

function viewAdvent(){
  const list = S.advents.filter(a => a.year === U.year);
  const add = `<button class="primary" data-act="newAdvent">+ Adventskalender ${U.year}</button>`;
  if(!list.length) return `<div class="empty"><div class="emptyart">${ICON.advent}</div><h2>Kein Adventskalender ${U.year}</h2><p>24 Türchen planen, füllen und abhaken.</p>${add}</div>`;
  return list.map(a => {
    const filled = a.slots.filter(s => s.text).length, ready = a.slots.filter(s => s.done).length;
    return `<section class="advent">
      <div class="ahead"><div><h2>${esc(a.title)}</h2><small>${a.personId ? 'für ' + esc(pname(a.personId)) : 'ohne Person'}${a.date ? ' · ' + fmt(a.date) : ''}</small></div>
        <button class="ghost sm" data-act="editAdvent" data-id="${a.id}">Bearbeiten</button></div>
      <div class="aprog"><span style="width:${filled/24*100}%"></span><span class="r" style="width:${ready/24*100}%"></span></div>
      <small class="muted">${filled}/24 geplant · ${ready}/24 bereit</small>
      <div class="agrid">${a.slots.map((s, i) => `<button class="tile ${s.text ? 'filled' : ''} ${s.done ? 'done' : ''}" data-act="editSlot" data-id="${a.id}" data-i="${i}">
        <span class="n">${i+1}</span><span class="t">${esc(s.text)}</span></button>`).join('')}</div></section>`; }).join('') + `<div class="center">${add}</div>`;
}

/* ---------- import a .json (the user's own button; the Life Backup tile can restore everything too) ----------
   Takes: an old Geschenke export {app:'geschenke', exportedAt, people, entries, advents}, a Geschenke file from the Life
   export, or a whole Life backup (modules.care['geschenke.v1']). MERGES by id: new people/entries/advents are added,
   the same id is replaced only when the imported one was changed later (updated/created). Face ID settings stay. */
function giftsFrom(o){
  if(o && o.app === 'life' && o.modules){ const raw = (o.modules.care || {})[KEY]; o = raw ? JSON.parse(raw) : null; }
  if(!o || !Array.isArray(o.people) || !Array.isArray(o.entries)) throw new Error('keine Geschenke-Daten in dieser Datei');
  return o;
}
function importJson(){
  const inp = document.createElement('input'); inp.type = 'file'; // no accept filter: iOS greys out .json files with some filters
  inp.onchange = async () => { const f = inp.files[0]; if(!f) return;
    try{
      const d = migrate(giftsFrom(JSON.parse(await f.text())));
      const when = x => +(x.updated || x.created || 0);
      const add = {}, upd = {};
      for(const k of ['people','entries','advents']){ add[k] = 0; upd[k] = 0;
        const have = new Map(S[k].map(x => [x.id, x]));
        for(const x of d[k]){ const cur = x.id && have.get(x.id);
          if(!cur){ add[k]++; have.set(x.id || (x.id = uid()), x); }
          else if(when(x) > when(cur)){ upd[k]++; have.set(x.id, x); } }
        S[k] = [...have.values()]; }
      const merged = dedupePeople(S); delete S._merged;
      const n = add.people + add.entries + add.advents + upd.people + upd.entries + upd.advents; add.people = Math.max(0, add.people - merged);
      if(!n){ toast('Alles aus ' + f.name + ' ist schon da'); return; }
      if(!confirm(`Aus ${f.name}: ${add.people} neue Personen, ${add.entries} neue Einträge, ${add.advents} Adventskalender`
        + (upd.people + upd.entries + upd.advents ? `, ${upd.people + upd.entries + upd.advents} aktualisiert` : '') + '.\nÜbernehmen?')){ S = migrate(JSON.parse(localStorage.getItem(KEY) || 'null')); return; }
      S.meta.changedAt = Date.now(); S.meta.importedAt = S.meta.changedAt; persist();
      U.person = null; U.tab = 'personen'; render(); toast('Importiert ✓');
    }catch(e){ toast('Import: ' + e.message); }
  };
  inp.click();
}

function viewMore(){
  const st = S.settings;
  const lockOk = !!(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
  const Ld = window.GiftLoader;
  return `<h2 class="ptitle">Mehr</h2>
  <div class="card">
    <h3>${ICON.face} Face ID</h3>
    ${st.lock ? `<p>Die App ist mit Face ID geschützt. Gesperrt wird ${st.lockAfter === 0 ? 'sofort' : `nach ${st.lockAfter >= 60 ? st.lockAfter/60 + ' Min.' : st.lockAfter + ' Sek.'}`} im Hintergrund.</p>
      <div class="seg" id="lockAfterSeg">${[[0,'Sofort'],[60,'1 Min.'],[300,'5 Min.'],[900,'15 Min.']].map(([v,l]) => `<button class="${st.lockAfter === v ? 'on' : ''}" data-act="lockAfter" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="grid2"><button data-act="lockNow">Jetzt sperren</button><button data-act="lockOff">Ausschalten</button></div>`
    : lockOk ? `<p>Beim Öffnen der App wird Face ID verlangt. Dazu legt die App einen Passkey an (bleibt im iCloud-Schlüsselbund).</p><button class="primary" data-act="lockOn">Face ID einschalten</button>`
    : `<p class="muted">Auf diesem Gerät/Browser nicht verfügbar. Auf dem iPhone über die installierte App (Safari → Zum Home-Bildschirm).</p>`}
  </div>
  <div class="card">
    <h3>Daten</h3>
    <p>${S.people.length} Personen · ${S.entries.length} Einträge · ${S.advents.length} Adventskalender</p>
    <button class="primary" data-act="importJson">Importieren (.json)</button>
    <p class="small">Alter Geschenke-Export, Geschenke-Datei aus Life oder ganzes Life-Backup. Wird mit deinen Daten zusammengeführt, nichts geht verloren.</p>
    <button data-act="importNotes">Aus Notizen importieren…</button>
    <p class="small">Sichern und ganz Wiederherstellen: Life-Launcher → Kachel <b>Backup</b>.</p>
  </div>
  ${Ld ? `<div class="card"><h3>App-Version</h3><p class="small">Version <code>${esc((Ld.sha||'').slice(0,7))}</code>${Ld.pinned ? ' · Updates pausiert' : ''}</p>
    <div class="grid2"><button data-act="checkUpd">Nach Updates suchen</button>${Ld.pinned ? '<button data-act="unpin">Updates fortsetzen</button>' : Ld.hasPrevious ? '<button data-act="rollback">Vorherige Version</button>' : ''}</div></div>` : ''}
  <div class="card"><h3>Gefahrenzone</h3><button class="danger" data-act="wipe">Alle Daten auf diesem Gerät löschen</button></div>
  <p class="muted small center">Alles bleibt auf diesem Gerät. Nichts wird an einen Server geschickt.</p>`;
}

// ---------- sheets ----------
function openSheet(html){ $('#sheet').innerHTML = html; $('#sheetWrap').hidden = false; requestAnimationFrame(() => $('#sheetWrap').classList.add('on')); }
// swipe back (life-nav): first close the sheet, then leave the person, else life-nav goes to the launcher
window.lifeBack = () => { if(!$('#sheetWrap').hidden){ closeSheet(); return true; } if(U.person){ U.person = null; render(); scrollTo(0, 0); return true; } return false; };
function closeSheet(){ const w = $('#sheetWrap'); w.classList.remove('on'); setTimeout(() => { if(!w.classList.contains('on')){ w.hidden = true; $('#sheet').innerHTML = ''; } }, 220); }
const shead = t => `<div class="shead"><h2>${t}</h2><button class="x" data-act="closeSheet" aria-label="Schliessen">✕</button></div>`;
const segHtml = (name, opts, cur) => `<div class="seg" data-name="${name}">${opts.map(([v, l]) => `<button type="button" class="${v === cur ? 'on' : ''} ${name === 'status' ? 'st-' + v : ''}" data-act="seg" data-v="${v}">${l}</button>`).join('')}</div>`;
const segVal = name => $(`#sheet .seg[data-name="${name}"] .on`)?.dataset.v;
const peopleOptions = cur => `<option value="">Ideen-Pool (noch offen)</option>${sortedPeople().map(p => `<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="__new">+ Neue Person…</option>`;
const partRow = p => `<div class="partrow" data-pid="${p.id}"><input value="${esc(p.title)}" placeholder="Teil"><button type="button" class="x" data-act="rmPart" aria-label="entfernen">−</button></div>`;

function openEntry(e){
  const isNew = !e.id;
  openSheet(shead(isNew ? 'Neuer Eintrag' : 'Eintrag bearbeiten') + `<form id="ef" onsubmit="return false" data-id="${e.id||''}">
    <label class="fld"><span>Was?</span><input name="title" value="${esc(e.title)}" placeholder="z.B. Buch, Konzert, Fondue-Abend…" autocomplete="off" maxlength="${TITLE_MAX}"></label>
    ${segHtml('kind', Object.entries(KINDS), e.kind)}
    <label class="fld"><span>Für</span><select name="personId">${peopleOptions(e.personId)}</select></label>
    ${segHtml('status', STATUS.map(s => [s, STATUS_L[s]]), e.status)}
    <div class="two"><label class="fld"><span>Anlass</span><select name="occasion"><option value="">–</option>${OCCASIONS.map(o => `<option ${o === e.occasion ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
      <label class="fld"><span>Preis (CHF)</span><input name="price" inputmode="decimal" value="${e.price ?? ''}" placeholder="optional"></label></div>
    <div class="fld"><span>Wann?</span>${segHtml('when', [['year', 'Idee – ohne Datum'], ['date', 'Genaues Datum']], e.date ? 'date' : 'year')}</div>
    <input type="hidden" name="year" value="${e.year}">
    <label class="fld" id="wDate" ${e.date ? '' : 'hidden'}><span>Datum</span>${dateInput('date', e.date)}</label>
    <label class="fld"><span>Link</span><input name="link" type="url" value="${esc(e.link)}" placeholder="https://…"></label>
    <label class="fld"><span>Notiz</span><textarea name="note" rows="2" placeholder="Grösse, Farbe, wo kaufen…">${esc(e.note)}</textarea></label>
    <div class="fld"><span>Teile</span><div id="partsEd">${e.parts.map(partRow).join('')}</div><button type="button" class="link" data-act="addPart">+ Teil hinzufügen</button></div>
    <div class="actions">${isNew ? '' : `<button type="button" class="danger" data-act="delEntry" data-id="${e.id}">Löschen</button>`}
      <button type="button" class="primary" data-act="saveEntry">Speichern</button></div></form>`);
  window._entryDraft = e;
  if(isNew) setTimeout(() => $('#ef [name=title]')?.focus(), 250);
}
function newEntryDraft(pid, date){
  const y = date ? +date.slice(0,4) : U.year;
  return {id:null, personId:pid||null, year:y, date:date||null, occasion:guessOccasion(date, pid), kind:'geschenk', status: date ? 'geplant' : 'idee', title:'', price:null, link:'', note:'', parts:[]};
}
// "+ Person" in a Demnächst day: pick people (or type new names) who are part of that day, no gift needed yet
function openAddPeople(d){
  const onDay = S.entries.filter(e => e.date === d), have = new Set(onDay.map(e => e.personId));
  const occ = onDay.find(e => e.occasion)?.occasion || guessOccasion(d) || '';
  const free = S.people.filter(p => !have.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  openSheet(shead(`Wer ist dabei?`) + `<p class="small muted">${esc(occ || 'Termin')} · ${fmt(d)}</p>
    <div id="addp" class="addp">${free.length ? free.map(p => `<label class="addpp"><input type="checkbox" value="${p.id}"><span class="av" style="--h:${hue(p.name)}">${esc(initials(p.name))}</span><b>${esc(p.name)}</b></label>`).join('')
      : '<p class="small muted">Alle Personen sind schon dabei.</p>'}</div>
    <label class="fld"><span>Neue Person</span><input id="addpNew" placeholder="Name (mehrere mit Komma)" autocomplete="off"></label>
    <div class="actions"><button type="button" class="primary" data-act="calAddSave" data-date="${d}" data-occ="${esc(occ)}">Hinzufügen</button></div>`);
}
function saveEntryForm(){
  const f = $('#ef'), v = n => clean1(f.elements[n].value);
  const bad = (n, msg) => { const el = f.elements[n]; el.classList.add('bad'); el.focus(); toast(msg); };
  const draft = window._entryDraft || {};
  const byYear = segVal('when') === 'year';
  const title = v('title'), date = byYear ? null : readDate(f, 'date'); if(date === undefined) return;
  if(!byYear && !date){ toast('Bitte ein Datum eingeben oder „Idee – ohne Datum“ wählen'); f.elements.date.focus(); return; }
  if(!title && !date){ toast('Bitte etwas eintragen'); return; }
  let pid = v('personId'); if(pid === '__new') pid = '';
  if(title.length > TITLE_MAX){ bad('title', `Titel: höchstens ${TITLE_MAX} Zeichen`); return; }
  const priceTxt = v('price').replace(/^chf\s*/i, '').replace(/['\s]/g, '').replace(',', '.').replace(/\.[-–]$/, '');
  const price = priceTxt === '' ? NaN : Number(priceTxt);
  if(priceTxt !== '' && !(isFinite(price) && price >= 0 && price < 1e6)){ bad('price', 'Preis: bitte eine Zahl, z.B. 49.90'); return; }
  let link = v('link'); if(link && !/^https?:\/\//i.test(link)) link = 'https://' + link;
  if(link){ try{ const u = new URL(link); if(!u.hostname.includes('.') || /\s/.test(link)) throw 0; }catch(x){ bad('link', 'Link sieht nicht gültig aus'); return; } }
  const parts = $$('#partsEd .partrow').map(r => ({id:r.dataset.pid, title:clean1($('input', r).value), done:(draft.parts||[]).find(p => p.id === r.dataset.pid)?.done || false})).filter(p => p.title);
  const data = { title, date, personId:pid || null, occasion:v('occasion'), kind:segVal('kind') || 'geschenk', status:segVal('status') || 'idee',
    year: date ? +date.slice(0,4) : (+v('year') || U.year), price: isFinite(price) ? Math.round(price * 100) / 100 : null, link, note:cleanText(f.elements.note.value), parts };
  const id = f.dataset.id;
  if(id){ Object.assign(entry(id), data, {updated:Date.now()}); } else S.entries.push({id:uid(), created:Date.now(), updated:Date.now(), ...data});
  save(); closeSheet(); render(); toast('Gespeichert');
}

function openPersonForm(p){
  p = p || {id:null, name:'', birthday:null, note:''};
  const n = S.entries.filter(e => e.personId === p.id).length;
  openSheet(shead(p.id ? 'Person bearbeiten' : 'Neue Person') + `<form id="pf" onsubmit="return false" data-id="${p.id||''}">
    <label class="fld"><span>Name</span><input name="name" value="${esc(p.name)}" autocomplete="off" placeholder="Name" maxlength="${NAME_MAX}"></label>
    <label class="fld"><span>Geburtstag (optional)</span>${dateInput('birthday', p.birthday, {yearOptional:true, past:true})}</label>
    <label class="fld"><span>Notizen</span><textarea name="note" rows="3" placeholder="Grössen, Vorlieben, hat schon…, No-Gos">${esc(p.note)}</textarea></label>
    <div class="actions">${p.id ? `<button type="button" class="danger" data-act="delPerson" data-id="${p.id}" data-n="${n}">Löschen</button>` : ''}
      <button type="button" class="primary" data-act="savePerson">Speichern</button></div></form>`);
  if(!p.id) setTimeout(() => $('#pf [name=name]')?.focus(), 250);
}

function openAdventForm(a){
  a = a || {id:null, title:'Adventskalender', personId:null, date:`${U.year}-12-01`};
  openSheet(shead(a.id ? 'Adventskalender' : 'Neuer Adventskalender') + `<form id="af" onsubmit="return false" data-id="${a.id||''}">
    <label class="fld"><span>Titel</span><input name="title" value="${esc(a.title)}" maxlength="${TITLE_MAX}"></label>
    <label class="fld"><span>Für</span><select name="personId">${peopleOptions(a.personId).replace('Ideen-Pool (noch offen)', '– niemand –').replace(/<option value="__new">.*?<\/option>/, '')}</select></label>
    <label class="fld"><span>Übergabe am</span>${dateInput('date', a.date)}</label>
    <div class="actions">${a.id ? `<button type="button" class="danger" data-act="delAdvent" data-id="${a.id}">Löschen</button>` : ''}<button type="button" class="primary" data-act="saveAdvent">Speichern</button></div></form>`);
}
function openSlot(aid, i){
  const a = advent(aid), s = a.slots[i];
  openSheet(shead(`Türchen ${i+1}`) + `<form id="sf" onsubmit="return false">
    <label class="fld"><span>Inhalt</span><input name="text" value="${esc(s.text)}" placeholder="Was kommt rein?" autocomplete="off"></label>
    <label class="toggle"><input type="checkbox" name="done" ${s.done ? 'checked' : ''}><span>Bereit (gekauft / verpackt)</span></label>
    <div class="actions">${i > 0 ? `<button type="button" data-act="slotGo" data-id="${aid}" data-i="${i-1}">‹ ${i}</button>` : ''}
      <button type="button" class="primary" data-act="slotGo" data-id="${aid}" data-i="${i}" data-stay="1">Speichern</button>
      ${i < 23 ? `<button type="button" data-act="slotGo" data-id="${aid}" data-i="${i+1}">${i+2} ›</button>` : ''}</div></form>`);
  window._slot = {aid, i};
  setTimeout(() => $('#sf [name=text]')?.focus(), 250);
}

// ---------- typed dates (no native date picker) ----------
// Accepts 11.2.2003, 11,02,03, 11/2/2003, 11022003, 11.2. (year only optional where allowed). Unknown birth year = '0000-MM-DD'.
function parseTyped(str, yearOptional, future=true){
  const s = String(str || '').trim();
  if(!s) return {iso:null};
  let m = s.match(/^(\d{1,2})[.,/\-\s]+(\d{1,2})(?:[.,/\-\s]+(\d{4}|\d{2}))?[.,]?$/);
  if(!m && /^\d+$/.test(s)){
    if(s.length === 8 || s.length === 6) m = [s, s.slice(0,2), s.slice(2,4), s.slice(4)];
    else if(s.length === 4) m = [s, s.slice(0,2), s.slice(2,4), undefined];
  }
  if(!m) return {err:'Bitte so: TT.MM.JJJJ'};
  const d = +m[1], mo = +m[2];
  let y = null;
  if(m[3] === undefined){ if(!yearOptional) return {err:'Jahr fehlt (TT.MM.JJJJ)'}; }
  else { y = +m[3]; if(m[3].length === 2){ const cy = new Date().getFullYear(); y += 2000; if(!future && y > cy) y -= 100; } }
  if(mo < 1 || mo > 12) return {err:`Monat ${mo} gibt es nicht`};
  if(d < 1 || d > new Date(y ?? 2000, mo, 0).getDate()) return {err:`Den ${d}. ${MONTHS[mo-1]}${y ? ' ' + y : ''} gibt es nicht`};
  if(y !== null && (y < 1900 || y > 2100)) return {err:'Jahr prüfen'};
  const iso = `${y ?? '0000'}-${pad(mo)}-${pad(d)}`;
  if(!future && y !== null && iso > today()) return {err:'Liegt in der Zukunft'};
  return {iso};
}
const fmtTyped = iso => !iso ? '' : iso.startsWith('0000') ? `${iso.slice(8)}.${iso.slice(5,7)}.` : fmt(iso);
const readableDate = iso => { const d = +iso.slice(8), m = +iso.slice(5,7); return `${d}. ${MONTHS[m-1]}${iso.startsWith('0000') ? '' : ' ' + iso.slice(0,4)}`; };
// opt.yearOptional (birthdays), opt.past (no future dates)
const dateInput = (name, iso, opt={}) => `<input name="${name}" class="dt" value="${fmtTyped(iso)}" data-yopt="${opt.yearOptional ? 1 : ''}" data-past="${opt.past ? 1 : ''}"
  placeholder="${opt.yearOptional ? 'TT.MM.JJJJ – Jahr optional' : 'TT.MM.JJJJ'}" inputmode="decimal" autocomplete="off" enterkeyhint="done"><small class="dthint"></small>`;
const parseField = el => parseTyped(el.value, el.dataset.yopt === '1', el.dataset.past !== '1');
function dateHint(el){
  const r = parseField(el), h = el.nextElementSibling;
  el.classList.toggle('bad', !!r.err && el.value.trim().length >= 4);
  if(h) { h.className = 'dthint ' + (r.err ? 'err' : 'ok'); h.textContent = !el.value.trim() ? '' : r.err ? (el.value.trim().length >= 4 ? r.err : '') : readableDate(r.iso); }
  return r;
}
// Reads a date field of a form; shows the problem and returns undefined when it is not valid
function readDate(f, name){
  const el = f.elements[name], r = dateHint(el);
  if(r.err){ el.classList.add('bad'); el.nextElementSibling.textContent = r.err; el.nextElementSibling.className = 'dthint err'; el.focus(); toast(r.err); return undefined; }
  return r.iso;
}
const setDate = (f, name, iso) => { const el = f.elements[name]; el.value = fmtTyped(iso); dateHint(el); };
// Entry form "Wann?": either an idea for a whole year (no date) or an exact date (its year follows from the date)
function setWhen(mode){
  const f = $('#ef'); if(!f) return;
  $$('#sheet .seg[data-name="when"] button').forEach(b => b.classList.toggle('on', b.dataset.v === mode));
  $('#wDate').hidden = mode !== 'date';
  if(mode === 'year'){ const iso = parseField(f.elements.date).iso; if(iso) f.elements.year.value = iso.slice(0,4); }
}
const setEntryDate = (f, iso) => { setDate(f, 'date', iso); setWhen('date'); };

// ---------- notes import ----------
// Reads the Apple-Notes list format, flat (people as headings) or nested (people as bullets → dates → gifts → parts).
const BULLET = /^(\s*)(?:[*•◦▪·‣-]|\d+[.)])(?:\s+(.*))?$/;
const DATE_RE = /^(\d{1,2}|XX)\.(\d{1,2})\.(\d{4}|\d{2})(?!\d)(\?)?\s*(?:\(([^)]*)\))?\s*(?:[–—-]\s*)?(.*)$/i;
function noteTree(text){
  const roots = [], stack = [];
  for(const raw of text.replace(/\r/g, '').split('\n')){
    if(!raw.trim()) continue;
    const b = raw.match(BULLET);
    const node = b ? {indent:b[1].replace(/\t/g, '   ').length, text:(b[2]||'').trim(), bullet:true, kids:[]}
                   : {indent:-1, text:raw.trim(), bullet:false, kids:[]};
    while(stack.length && stack[stack.length-1].indent >= node.indent) stack.pop();
    (stack.length ? stack[stack.length-1].kids : roots).push(node);
    stack.push(node);
  }
  return roots;
}
function parseNotes(text, defYear){
  const out = {people:[], entries:[], advents:[]}, t0 = today();
  const getPerson = name => {
    name = clean1(name); const k = nameKey(name);
    let p = out.people.find(x => nameKey(x.name) === k) || S.people.find(x => nameKey(x.name) === k);
    if(!p){ p = {id:uid(), name, birthday:null, note:''}; out.people.push(p); }
    return p;
  };
  const parseDate = s => {
    const m = String(s).match(DATE_RE); if(!m) return null;
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return {iso: /^xx$/i.test(m[1]) ? null : `${y}-${pad(m[2])}-${pad(m[1])}`, year:y, unsure:!!m[4], extra:(m[5]||'').trim(), rest:(m[6]||'').trim()};
  };
  const findDate = s => parseDate((String(s).match(/(\d{1,2}|XX)\.\d{1,2}\.\d{2,4}/i) || [''])[0]);
  const mk = (pid, title, ctx, note='', kids=[]) => {
    let kind = 'geschenk'; const notes = [note, ctx.note];
    title = title.replace(/^aktivit[aä]t\s*:\s*/i, () => { kind = 'aktivitaet'; return ''; })
                 .replace(/^geschenk\s*:\s*/i, '')
                 .replace(/^geteilt\s*:\s*/i, () => { notes.push('Geteilt'); return ''; });
    if(/gutschein/i.test(title)) kind = 'gutschein';
    title = title.replace(/\s*:\s*$/, '');
    const date = ctx.date || null;
    let status = ctx.past ? 'verschenkt' : !date ? 'idee' : date < t0 ? 'verschenkt' : 'geplant';
    if(/\?$/.test(title) && status === 'geplant') status = 'idee';
    const e = {id:uid(), created:Date.now(), personId:pid, year: date ? +date.slice(0,4) : ctx.year, date, occasion:'', kind, status,
      title, price:null, link:'', note:[...new Set(notes.filter(Boolean))].join(' · '), parts:[]};
    const flat = ns => ns.forEach(n => { if(n.text) e.parts.push({id:uid(), title:n.text, done:false}); flat(n.kids); });
    flat(kids);
    out.entries.push(e); return e;
  };
  const mkAdvent = (pid, year, date) => { const a = {id:uid(), title:'Adventskalender', personId:pid, year, date, slots:Array.from({length:24}, () => ({text:'', done:false}))}; out.advents.push(a); return a; };
  const slots = (a, line) => {
    const t = String(line).split(/(?:^|\s+)(\d{1,2}):(?=\s|$)/);
    for(let k = 1; k < t.length; k += 2){ const i = +t[k] - 1, txt = (t[k+1]||'').trim(); if(i >= 0 && i < 24 && txt) a.slots[i] = {text:txt, done:false}; }
  };
  const fillAdvent = (a, nodes) => nodes.forEach(n => { slots(a, n.text); fillAdvent(a, n.kids); });
  const drop = e => { const i = out.entries.indexOf(e); if(i >= 0) out.entries.splice(i, 1); };

  // gifts of one person; a bare date without sub-items applies to the following lines (flat format)
  const walk = (pid, nodes, ctx) => {
    let cur = {...ctx}, ph = null;
    for(const n of nodes){
      const t = n.text; if(!t) continue;
      if(/^\d{4}$/.test(t)){ const c = {...cur, year:+t, date:null, note:''}; if(n.kids.length) walk(pid, n.kids, c); else { cur = c; ph = null; } continue; }
      const d = parseDate(t);
      if(/adventskalender/i.test(t) && (d || /^adventskalender/i.test(t))){
        const dd = d || findDate(t); fillAdvent(mkAdvent(pid, dd?.year || cur.year, dd?.iso || null), n.kids); continue; }
      if(d){
        const c = {...cur, date:d.iso, year:d.year, note:[d.unsure ? 'Datum unsicher' : '', d.extra].filter(Boolean).join(' · ')};
        if(d.rest){ mk(pid, d.rest, c, '', n.kids); continue; }
        const before = out.entries.length;
        if(n.kids.length) walk(pid, n.kids, c);
        if(out.entries.length === before){ const p = mk(pid, '', c); if(!n.kids.some(k => k.text)){ cur = c; ph = p; } }
        continue;
      }
      if(ph){ drop(ph); ph = null; }
      mk(pid, t, cur, '', n.kids);
    }
  };

  let section = null, sectionDate = null, adv = null;
  const base = () => ({date:sectionDate, year: sectionDate ? +sectionDate.slice(0,4) : defYear, note:''});
  const sectionItems = nodes => nodes.forEach(n => {
    if(!n.text) return;
    if(n.kids.length) walk(getPerson(n.text.replace(/:$/, '')).id, n.kids, base());
    else if(section === 'past') mk(null, n.text, {date:null, year:defYear - 1, past:true, note:''}, 'Bisherig');
    else mk(null, n.text, base());
  });
  for(const n of noteTree(text)){
    const t = n.text;
    if(adv && /^\d{1,2}:/.test(t)){ slots(adv, t); fillAdvent(adv, n.kids); continue; }
    adv = null;
    if(!n.bullet){
      if(/^bisherig/i.test(t)){ section = 'past'; sectionDate = null; sectionItems(n.kids); continue; }
      const hd = t.match(/^(weitere\s+)?geschenke\b(.*)$/i);
      if(hd){ section = 'gifts'; sectionDate = findDate(hd[2])?.iso || null; sectionItems(n.kids); continue; }
      if(/^adventskalender/i.test(t)){ const d = findDate(t); adv = mkAdvent(null, d?.year || defYear, d?.iso || null); fillAdvent(adv, n.kids); continue; }
      section = 'gifts';
      walk(getPerson(t.replace(/:$/, '')).id, n.kids, base());
      continue;
    }
    sectionItems([n]);
  }
  // "Bisherig" items that also appear at a person belong to that person
  out.entries.filter(e => !e.personId && e.note === 'Bisherig').forEach(e => {
    const twins = out.entries.filter(x => x.personId && x.title.toLowerCase() === e.title.toLowerCase());
    if(twins.length){ twins.forEach(x => x.note = [x.note, 'Bisherig'].filter(Boolean).join(' · ')); drop(e); }
  });
  out.entries.forEach(e => { e.occasion = e.date ? (guessOccasion(e.date, e.personId) || '') : ''; });
  return out;
}
function openNotesImport(){
  openSheet(shead('Aus Notizen importieren') + `<p class="small muted">Füge deine Liste ein (z.B. aus Apple Notizen). Erkannt werden Personen (als Überschrift oder Aufzählungspunkt), Daten wie 24.12.2026 oder 11.02.26 mit den Geschenken darunter, Ideen ohne Datum, Unterpunkte als Teile, «Aktivität:», «Geteilt:», «Gutschein», «Bisherig» und Adventskalender mit «01: …».</p>
    <textarea id="notesIn" rows="10" placeholder="Person 01&#10;* 24.12.2026 – Buch&#10;* Idee ohne Datum"></textarea>
    <label class="fld"><span>Jahr für Einträge ohne Datum</span><input id="notesYear" type="number" value="${U.year}"></label>
    <div id="notesPrev"></div>
    <div class="actions"><button type="button" data-act="notesPaste">Einfügen</button><button type="button" class="primary" data-act="notesParse">Vorschau</button></div>`);
}
function notesPreview(){
  const r = parseNotes($('#notesIn').value, +$('#notesYear').value || U.year);
  window._notes = r;
  const names = id => r.people.find(p => p.id === id)?.name || pname(id);
  const per = new Map(); r.entries.forEach(e => { const k = names(e.personId); per.set(k, (per.get(k)||0) + 1); });
  $('#notesPrev').innerHTML = `<div class="card soft"><b>${r.people.length} neue Personen · ${r.entries.length} Einträge · ${r.advents.length} Adventskalender</b>
    <ul class="small">${[...per.entries()].map(([k, n]) => `<li>${esc(k)}: ${n}</li>`).join('')}${r.advents.map(a => `<li>Adventskalender ${a.year}: ${a.slots.filter(s => s.text).length}/24</li>`).join('')}</ul>
    <button class="primary" data-act="notesApply" ${r.entries.length || r.advents.length || r.people.length ? '' : 'disabled'}>Übernehmen</button></div>`;
}

// ---------- Face ID (WebAuthn passkey on this device) ----------
const b64u = {
  enc: buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0)),
};
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const hashPin = async pin => b64u.enc(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('geschenke:' + pin)));
const lockOn = () => !!(S.settings.lock && S.settings.credId);

async function faceCheck(){
  await navigator.credentials.get({publicKey:{ challenge:rand(32), timeout:60000, userVerification:'required',
    allowCredentials:[{type:'public-key', id:b64u.dec(S.settings.credId), transports:['internal','hybrid']}] }});
}
function openLockSetup(){
  openSheet(shead('Face ID einschalten') + `<p class="small">Lege zuerst einen <b>Ersatz-Code</b> (4–8 Ziffern) fest. Den brauchst du nur, falls Face ID mal nicht klappt.</p>
    <label class="fld"><span>Ersatz-Code</span><input id="pin1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off"></label>
    <label class="fld"><span>Nochmals</span><input id="pin2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off"></label>
    <div class="actions"><button class="primary" data-act="lockCreate">Weiter mit Face ID</button></div>`);
}
async function lockCreate(){
  const p1 = $('#pin1').value, p2 = $('#pin2').value;
  if(!/^\d{4,8}$/.test(p1)){ toast('Code: 4–8 Ziffern'); return; }
  if(p1 !== p2){ toast('Codes stimmen nicht überein'); return; }
  try{
    const cred = await navigator.credentials.create({publicKey:{
      challenge:rand(32), rp:{name:'Geschenke'}, timeout:60000,
      user:{id:rand(16), name:'Geschenke', displayName:'Geschenke'},
      pubKeyCredParams:[{type:'public-key', alg:-7}, {type:'public-key', alg:-257}],
      authenticatorSelection:{authenticatorAttachment:'platform', userVerification:'required', residentKey:'preferred'} }});
    S.settings.credId = b64u.enc(cred.rawId); S.settings.pinHash = await hashPin(p1); S.settings.lock = true; persist();
    closeSheet(); render(); toast('Face ID ist eingeschaltet');
  }catch(e){ toast(e.name === 'NotAllowedError' ? 'Abgebrochen' : 'Face ID ging nicht: ' + e.message); }
}
function lockNow(){
  if(!lockOn()) return;
  L.locked = true; closeSheet(); $('#view').innerHTML = '';
  document.documentElement.classList.add('is-locked');
  const el = $('#lock'); el.hidden = false;
  el.innerHTML = `<div class="lockbox"><div class="lockicon">${ICON.gift}</div><h2>Geschenke</h2><p>Gesperrt – damit niemand spickt 🤫</p>
    <button class="primary" data-act="unlockFace">${ICON.face} Mit Face ID entsperren</button>
    <button class="link" data-act="unlockPinShow">Ersatz-Code verwenden</button>
    <div id="pinBox" hidden><input id="pinIn" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" placeholder="Code" autocomplete="off"><button data-act="unlockPin">OK</button></div></div>`;
}
function unlock(){ L.locked = false; $('#lock').hidden = true; $('#lock').innerHTML = ''; document.documentElement.classList.remove('is-locked'); render(); }
async function unlockFace(silent){
  try{ await faceCheck(); unlock(); }
  catch(e){ if(!silent) toast(e.name === 'NotAllowedError' ? 'Nicht entsperrt' : 'Face ID: ' + e.message); }
}
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ L.hiddenAt = Date.now(); document.documentElement.classList.add('veil'); return; }
  document.documentElement.classList.remove('veil');
  if(lockOn() && !L.locked && Date.now() - L.hiddenAt >= S.settings.lockAfter * 1000){ lockNow(); unlockFace(true); }
});

// ---------- events ----------
const LOCK_ACTS = new Set(['unlockFace','unlockPinShow','unlockPin']);
document.addEventListener('click', async ev => {
  const el = ev.target.closest('[data-act]');
  if(!el) return;
  if(ev.target.closest('a[href]') && el.dataset.act === 'editEntry') return; // links inside an entry open normally
  const act = el.dataset.act, id = el.dataset.id;
  if(L.locked && !LOCK_ACTS.has(act)) return;
  switch(act){
    case 'tab': U.tab = el.dataset.tab; U.person = null; render(); scrollTo(0, 0); break;
    case 'yearPrev': U.year--; render(); break;
    case 'yearNext': U.year++; render(); break;
    case 'setYear': U.year = +el.dataset.year; render(); scrollTo(0, 0); break;
    case 'openPerson': if(!id) break; U.tab = 'personen'; U.person = id; render(); scrollTo(0, 0); break;
    case 'closePerson': U.person = null; render(); break;
    case 'closeSheet': closeSheet(); break;
    case 'newEntry': {
      const pid = el.dataset.pool ? null : (el.dataset.person || (U.tab === 'personen' ? U.person : null));
      openEntry(newEntryDraft(pid, el.dataset.date)); break; }
    case 'editEntry': { const e = entry(id); if(e) openEntry(JSON.parse(JSON.stringify(e))); break; }
    case 'cycleStatus': { const e = entry(id); e.status = STATUS[(STATUS.indexOf(e.status) + 1) % STATUS.length]; e.updated = Date.now(); (e.statusLog = e.statusLog || []).push({t:e.updated, s:e.status}); save(); render(); break; }
    case 'togglePart': { const p = entry(id).parts.find(x => x.id === el.dataset.part); p.done = !p.done; p.at = Date.now(); entry(id).updated = p.at; save(); render(); break; }
    case 'seg': if(el.parentElement.dataset.name === 'when'){ setWhen(el.dataset.v); break; }
      $$('button', el.parentElement).forEach(b => b.classList.toggle('on', b === el));
      if(el.parentElement.dataset.name === 'status' && el.dataset.v !== 'idee' && !$('#ef [name=date]').value.trim()){
        const f = $('#ef'), d = occasionDate(f.elements.occasion.value, +f.elements.year.value || U.year, f.elements.personId.value); if(d) setEntryDate(f, d); }
      break;
    case 'addPart': $('#partsEd').insertAdjacentHTML('beforeend', partRow({id:uid(), title:''})); $('#partsEd .partrow:last-child input').focus(); break;
    case 'rmPart': el.closest('.partrow').remove(); break;
    case 'saveEntry': saveEntryForm(); break;
    case 'calAddPeople': openAddPeople(el.dataset.date); break;
    case 'calAddSave': {
      const d = el.dataset.date, occ = el.dataset.occ || '', now = Date.now();
      const ids = $$('#addp input[type=checkbox]:checked').map(c => c.value);
      const tooLong = $('#addpNew').value.split(',').map(clean1).find(n => n.length > NAME_MAX);
      if(tooLong){ toast(`Name: höchstens ${NAME_MAX} Zeichen`); break; }
      $('#addpNew').value.split(',').map(clean1).filter(Boolean).forEach(name => {
        let p = personByName(name);
        if(!p){ p = {id:uid(), created:now, updated:now, name, birthday:null, note:''}; S.people.push(p); }
        if(!ids.includes(p.id)) ids.push(p.id); });
      const have = new Set(S.entries.filter(e => e.date === d).map(e => e.personId));
      const add = ids.filter(pid => !have.has(pid));
      if(!add.length){ toast('Niemand ausgewählt'); break; }
      // a person on a day without a gift yet = an empty entry ("noch nichts geplant")
      add.forEach(pid => S.entries.push({id:uid(), created:now, updated:now, personId:pid, year:+d.slice(0,4), date:d, occasion:occ,
        kind:'geschenk', status:'geplant', title:'', price:null, link:'', note:'', parts:[]}));
      save(); closeSheet(); render(); toast(add.length === 1 ? `${pname(add[0])} hinzugefügt` : `${add.length} Personen hinzugefügt`); break; }
    case 'calRemove': { // take a person off one day (e.g. Weihnachten): gifts stay as ideas of that year, empty placeholders go
      const pid = el.dataset.person || null, d = el.dataset.date, list = S.entries.filter(e => (e.personId||null) === pid && e.date === d);
      if(!list.length) break; const named = list.filter(e => e.title), occ = list.find(e => e.occasion)?.occasion || guessOccasion(d, pid) || fmt(d);
      if(!confirm(`${pname(pid)} aus ${occ} (${fmt(d)}) nehmen?${named.length ? `\n${named.length === 1 ? 'Das Geschenk bleibt' : `Die ${named.length} Geschenke bleiben`} als Idee ohne Datum bei ${pname(pid)}.` : ''}`)) break;
      const now = Date.now();
      named.forEach(e => { e.date = null; e.year = +d.slice(0,4); if(e.occasion === occ) e.occasion = ''; e.updated = now; });
      S.entries = S.entries.filter(e => !(list.includes(e) && !e.title));
      save(); render(); toast(`${pname(pid)} entfernt`); break; }
    case 'delEntry': if(confirm('Diesen Eintrag löschen?')){ S.entries = S.entries.filter(e => e.id !== id); save(); closeSheet(); render(); toast('Gelöscht'); } break;

    case 'newPerson': openPersonForm(); break;
    case 'editPerson': openPersonForm(person(id)); if(el.dataset.focus) setTimeout(() => $(`#pf [name=${el.dataset.focus}]`)?.focus(), 250); break;
    case 'savePerson': {
      const f = $('#pf'), name = clean1(f.elements.name.value), nameEl = f.elements.name;
      nameEl.value = name;
      if(!name){ nameEl.classList.add('bad'); nameEl.focus(); toast('Name fehlt'); break; }
      if(name.length > NAME_MAX){ nameEl.classList.add('bad'); nameEl.focus(); toast(`Name: höchstens ${NAME_MAX} Zeichen`); break; }
      const twin = personByName(name, f.dataset.id || null);
      if(twin){ nameEl.classList.add('bad'); nameEl.focus(); toast(`„${twin.name}“ gibt es schon`); break; }
      const birthday = readDate(f, 'birthday'); if(birthday === undefined) break;
      const data = {name, birthday, note:cleanText(f.elements.note.value)};
      if(f.dataset.id) Object.assign(person(f.dataset.id), data, {updated:Date.now()}); else { const p = {id:uid(), created:Date.now(), updated:Date.now(), ...data}; S.people.push(p); U.person = p.id; U.tab = 'personen'; }
      save(); closeSheet(); render(); break; }
    case 'delPerson': {
      const n = +el.dataset.n;
      if(!confirm(`${person(id).name} löschen?${n ? `\n${n} Einträge werden ebenfalls gelöscht.` : ''}`)) break;
      S.people = S.people.filter(p => p.id !== id); S.entries = S.entries.filter(e => e.personId !== id);
      S.advents.forEach(a => { if(a.personId === id) a.personId = null; });
      U.person = null; save(); closeSheet(); render(); toast('Gelöscht'); break; }

    case 'newAdvent': openAdventForm(); break;
    case 'editAdvent': openAdventForm(advent(id)); break;
    case 'saveAdvent': {
      const f = $('#af'), date = readDate(f, 'date'); if(date === undefined) break;
      const data = {title:clean1(f.elements.title.value).slice(0, TITLE_MAX) || 'Adventskalender', personId:f.elements.personId.value || null, date, year: date ? +date.slice(0,4) : U.year};
      if(f.dataset.id) Object.assign(advent(f.dataset.id), data, {updated:Date.now()}); else S.advents.push({id:uid(), created:Date.now(), updated:Date.now(), slots:Array.from({length:24}, () => ({text:'', done:false})), ...data});
      save(); closeSheet(); render(); break; }
    case 'delAdvent': if(confirm('Diesen Adventskalender löschen?')){ S.advents = S.advents.filter(a => a.id !== id); save(); closeSheet(); render(); } break;
    case 'editSlot': openSlot(id, +el.dataset.i); break;
    case 'slotGo': {
      const {aid, i} = window._slot, f = $('#sf'), a = advent(aid);
      a.slots[i] = {text:cleanText(f.elements.text.value), done:f.elements.done.checked}; save(); render();
      if(el.dataset.stay) closeSheet(); else openSlot(id, +el.dataset.i);
      break; }

    case 'importNotes': openNotesImport(); break;
    case 'importJson': importJson(); break;
    case 'notesPaste': try{ $('#notesIn').value = await navigator.clipboard.readText(); notesPreview(); }catch(e){ toast('Lange tippen → Einsetzen'); } break;
    case 'notesParse': notesPreview(); break;
    case 'notesApply': {
      const r = window._notes; if(!r) break;
      S.people.push(...r.people); S.entries.push(...r.entries); S.advents.push(...r.advents);
      save(); closeSheet(); U.tab = 'personen'; U.person = null; render(); toast(`${r.entries.length} Einträge übernommen`); break; }

    case 'wipe':
      if(confirm('Wirklich ALLE Geschenke-Daten auf diesem Gerät löschen?') && confirm('Sicher? Ohne Backup ist alles weg.')){
        const sec = S.settings; S = defaultState(); S.settings = sec; persist(); U.person = null; U.tab = 'personen'; render(); toast('Gelöscht'); }
      break;

    case 'lockOn': openLockSetup(); break;
    case 'lockCreate': lockCreate(); break;
    case 'lockOff': try{ await faceCheck(); S.settings.lock = false; S.settings.credId = null; S.settings.pinHash = null; persist(); render(); toast('Face ID ausgeschaltet'); }catch(e){ toast('Nicht bestätigt'); } break;
    case 'lockAfter': S.settings.lockAfter = +el.dataset.v; persist(); render(); break;
    case 'lockNow': lockNow(); break;
    case 'unlockFace': unlockFace(false); break;
    case 'unlockPinShow': $('#pinBox').hidden = false; $('#pinIn').focus(); break;
    case 'unlockPin': if(await hashPin($('#pinIn').value) === S.settings.pinHash) unlock(); else { $('#pinIn').value = ''; toast('Falscher Code'); } break;

    case 'checkUpd': window.GiftLoader?.checkNow(true); break;
    case 'rollback': if(confirm('Zur vorherigen App-Version wechseln?')) window.GiftLoader.rollback(); break;
    case 'unpin': window.GiftLoader.unpin(); break;
  }
});
document.addEventListener('input', ev => {
  if(ev.target.id === 'q'){ U.q = ev.target.value; renderIdeaList(); }
  if(ev.target.classList?.contains('dt')) dateHint(ev.target);
});
document.addEventListener('keydown', ev => {
  if(ev.key === 'Enter' && ev.target.id === 'pinIn') $('[data-act=unlockPin]').click();
  if(ev.key === 'Escape' && !$('#sheetWrap').hidden) closeSheet();
});
// ---------- Demnächst: drag & drop people within a day ----------
// The number starts a drag at once; a long press (350 ms) on the name works too. Done people (✓) cannot be moved.
const DND = {t:null, on:false, row:null, box:null, y:0, x:0, moved:false, block:0};
function dndCancel(){ clearTimeout(DND.t); DND.t = null; }
function dndStart(){
  DND.on = true; DND.row.classList.add('dragging'); DND.box.classList.add('sorting');
  document.documentElement.classList.add('dnd');
}
function dndEnd(){
  dndCancel(); if(!DND.on){ DND.row = null; return; }
  const row = DND.row, box = DND.box, d = row.dataset.date;
  DND.on = false; DND.row = null; DND.block = Date.now();
  row.classList.remove('dragging'); box.classList.remove('sorting'); document.documentElement.classList.remove('dnd');
  const ids = [...box.querySelectorAll(':scope > .cperson[data-date]')].map(r => r.dataset.pid);
  S.dayOrder = S.dayOrder || {}; S.dayOrder[d] = ids; save(); render();
}
document.addEventListener('pointerdown', ev => {
  const row = ev.target.closest('.crows > .cperson[data-date]:not(.ready)');
  if(!row || ev.target.closest('.cx, .cgift') || (ev.pointerType === 'mouse' && ev.button)) return;
  DND.row = row; DND.box = row.parentElement; DND.x = ev.clientX; DND.y = ev.clientY;
  if(ev.target.closest('.cnum')){ ev.preventDefault(); dndStart(); }
  else if(ev.target.closest('.cpname')) DND.t = setTimeout(dndStart, 350);
  else DND.row = null;
});
document.addEventListener('pointermove', ev => {
  if(!DND.row) return;
  if(!DND.on){ if(Math.hypot(ev.clientX - DND.x, ev.clientY - DND.y) > 8){ dndCancel(); DND.row = null; } return; }
  ev.preventDefault();
  const rows = [...DND.box.querySelectorAll(':scope > .cperson[data-date]:not(.ready)')], y = ev.clientY;
  for(const r of rows){ if(r === DND.row) continue; const b = r.getBoundingClientRect();
    if(y > b.top && y < b.bottom){ const after = y > b.top + b.height / 2; const before = DND.row.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING;
      if(before && after) r.after(DND.row); else if(!before && !after) r.before(DND.row);
      [...DND.box.querySelectorAll(':scope > .cperson[data-date]:not(.ready) .cnum')].forEach((n, i) => n.textContent = i + 1);
      break; } }
  if(y < 60) scrollBy(0, -8); else if(y > innerHeight - 60) scrollBy(0, 8);
}, {passive:false});
document.addEventListener('touchmove', ev => { if(DND.on) ev.preventDefault(); }, {passive:false});
document.addEventListener('pointerup', dndEnd);
document.addEventListener('pointercancel', () => { if(DND.on) dndEnd(); else { dndCancel(); DND.row = null; } });
document.addEventListener('contextmenu', ev => { if(ev.target.closest('.crows > .cperson')) ev.preventDefault(); });
// the tap that ends a drag must not open the person
document.addEventListener('click', ev => { if(Date.now() - DND.block < 400){ ev.stopPropagation(); ev.preventDefault(); } }, true);

// a field marked wrong turns normal again as soon as it is edited
document.addEventListener('input', ev => { const t = ev.target; if(t.classList?.contains('bad') && !t.classList.contains('dt')) t.classList.remove('bad'); });
document.addEventListener('change', async ev => {
  const t = ev.target;
  if(t.classList?.contains('dt')){ const r = dateHint(t); if(r.iso) t.value = fmtTyped(r.iso); }
  const f = t.form;
  if(f?.id === 'ef'){
    if(t.name === 'personId' && t.value === '__new'){
      const name = clean1(prompt('Name der neuen Person') || '').slice(0, NAME_MAX), twin = name && personByName(name);
      if(twin){ t.innerHTML = peopleOptions(twin.id); toast(`„${twin.name}“ gibt es schon – ausgewählt`); }
      else if(name){ const p = {id:uid(), created:Date.now(), updated:Date.now(), name, birthday:null, note:''}; S.people.push(p); save(); t.innerHTML = peopleOptions(p.id); }
      else t.value = '';
    }
    if(t.name === 'occasion' || t.name === 'personId'){
      const d = occasionDate(f.elements.occasion.value, +f.elements.year.value || U.year, f.elements.personId.value);
      if(d && (t.name === 'occasion' || f.elements.occasion.value === 'Geburtstag')) setEntryDate(f, d);
    }
    if(t.name === 'date'){ const iso = parseField(t).iso; if(iso){ f.elements.year.value = iso.slice(0,4); if(!f.elements.occasion.value) f.elements.occasion.value = guessOccasion(iso, f.elements.personId.value); } }
  }
});

// ---------- gestures (same as the Gym app) ----------
// Pull down at the top of a page: reloads the page (the loader then also picks up a new app version).
const PULL_AT = 60;
const atTop = () => window.scrollY <= 3;
let ptr = null, sh = null;
const ptrOn = () => !L.locked && $('#sheetWrap').hidden;
function ptrShow(d){
  let el = $('#ptr'); if(!el){ el = document.createElement('div'); el.id = 'ptr'; document.body.appendChild(el); }
  const ready = d >= PULL_AT; el.className = d > 0 ? 'on' + (ready ? ' ready' : '') : ''; el.style.height = Math.min(d, 110) + 'px';
  el.innerHTML = d > 0 ? `<span class="arw">${ready ? '⟳' : '↓'}</span>${ready ? 'Loslassen zum Neuladen' : 'Weiter ziehen'}` : '';
}
function ptrRefresh(){ location.reload(); }
// Sheets: drag down (from the top of their content) to close; the page behind never scrolls
function innerScroll(el, sheet){ for(; el && el !== sheet; el = el.parentElement){ if(el.scrollTop > 0 && el.scrollHeight > el.clientHeight) return true; } return false; }
function sheetEnd(){
  if(!sh) return; const p = sh; sh = null; if(!p.on) return;
  const el = p.sheet, dt = Math.max(1, Date.now() - p.t), fast = p.d > 40 && p.d / dt > 0.5;
  el.style.transition = 'transform .2s ease-out';
  if(p.d > 110 || fast){ el.style.transform = 'translateY(100%)'; setTimeout(() => { el.style.transition = el.style.transform = ''; closeSheet(); }, 190); }
  else { el.style.transform = ''; setTimeout(() => { el.style.transition = ''; }, 210); }
}
document.addEventListener('touchstart', ev => {
  const sheet = $('#sheetWrap').hidden ? null : $('#sheet');
  sh = sheet ? {y:ev.touches[0].clientY, x:ev.touches[0].clientX, sheet, d:0, on:false, t:Date.now(), tgt:ev.target} : null;
  ptr = ptrOn() && atTop() ? {y:ev.touches[0].clientY, d:0} : null;
}, {passive:true});
document.addEventListener('touchmove', ev => {
  if(sh){ const el = sh.sheet, dy = ev.touches[0].clientY - sh.y, dx = ev.touches[0].clientX - sh.x;
    if(!sh.on && dy > 6 && Math.abs(dy) > Math.abs(dx) && el.scrollTop <= 0 && el.contains(sh.tgt) && !innerScroll(sh.tgt, el)){ sh.on = true; sh.y = ev.touches[0].clientY; sh.t = Date.now(); }
    if(sh.on){ ev.preventDefault(); sh.d = Math.max(0, ev.touches[0].clientY - sh.y); el.style.transition = 'none'; el.style.transform = `translateY(${sh.d}px)`; return; }
    const canScroll = el.contains(sh.tgt) && el.scrollHeight > el.clientHeight && (dy < 0 ? el.scrollTop + el.clientHeight < el.scrollHeight : el.scrollTop > 0);
    if(!canScroll && !innerScroll(sh.tgt, el) && Math.abs(dy) >= Math.abs(dx)) ev.preventDefault();
    return; }
  if(ptr){ const dy = ev.touches[0].clientY - ptr.y;
    if(dy > 0 && atTop()){ ev.preventDefault(); ptr.d = dy * 0.5; ptrShow(ptr.d); } else if(ptr.d){ ptr.d = 0; ptrShow(0); } }
}, {passive:false});
document.addEventListener('touchend', () => {
  sheetEnd();
  if(ptr){ const p = ptr; ptr = null; ptrShow(0); if(p.d >= PULL_AT) ptrRefresh(); }
});
document.addEventListener('touchcancel', () => { if(sh){ sh.d = 0; sheetEnd(); } if(ptr){ ptr = null; ptrShow(0); } });

// ---------- boot ----------
if(window.DEMO_NOTES){ S = defaultState(); const r = parseNotes(window.DEMO_NOTES, U.year); S.people.push(...r.people); S.entries.push(...r.entries); S.advents.push(...r.advents);
  (window.DEMO_PATCH||(()=>{}))(S); }
if(lockOn()){ lockNow(); unlockFace(true); } else render();
window.__giftsBooted = true;
