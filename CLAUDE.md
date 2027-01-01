# Life – development notes

Static PWAs, no build step, GitHub Pages from branch `live` of `Lifer4life/life`: https://lifer4life.github.io/life/

- `index.html` – launcher (3×3 grid of module tiles with a status line each, Backup dialog). Tiles are built once; renders only update their texts
  (no tile is replaced under a finger); press feedback scales the inner `.in`, never the tap area. German UI. The launcher never scrolls: the grid is sized to the free space (`.gw` container query).
- Workout first: when a Health workout runs (`gym.v1.active`), the launcher opens `health/` on a fresh app start (sessionStorage `life.started`) or after 5+ min away;
  the home button still leads to the launcher. Health's workout screen has "☰ Menu" (woAway): tabs come back with a Workout tab, the workout keeps running.
- App usage (invisible): life-nav records every stretch a page is on screen in `life.usage` {s:[[startMs, module, sec]]} (module = folder, 'launcher', 'read');
  not journaled, in the backup but ignored by the backup check; export: Backup → "App-Nutzung exportieren". Reading = time from tapping Lesen (opens the Readest app via `readest://`, outside Life)
  until back in Life. Life cannot see when you leave Readest, so back in Life a card "Gelesen?" (`#lifeRd`, any page) asks for the minutes, pre-filled with the time away
  (max 120, ±5); only "Speichern" counts (`life.read.out` → `life.read.ask` {at,sec}, dropped after 24 h → `life.read` {s:[[startMs, sec]]}). `Life.readMin(from,to)`, shown on the Lesen tile.
  Sprachen works the same (`AWAY` in life-nav): the tile opens Babbel (`babbel://`), the card "Geübt?" also asks for the language and adds one entry ("Kurs / App", note Babbel) to `lang.v1`;
  `lang/` is reached from that card ("Alle Einträge") and from Ziele. If Babbel does not open, the launcher offers its App Store page after 3 s.
- Memory Training (`draw`): deck (every card once per round) + wrong answers again 2–4 cards later at random (`retryAdd`, once per card).
  The same card never comes within 2 cards of itself (`tr.hist`); a retry never follows a retry, so the deck always moves on.
  Flashcards: fixed card height (`.big.fc`) and the Nochmal/Gewusst row is always there (hidden until flipped), so the page never changes height between cards (no jump).
- Memory rounds draw cards balanced over the suits (`pickBalanced`: n/4 per suit, no suit left out). On every start Memory checks that all 4×13 cards
  of all 3 layers have word + picture and shows a red bar if not.
- Memory randomness: `rnd` uses `crypto.getRandomValues` (rejection sampling, no modulo bias), `shuf` = Fisher-Yates on it; every order in Memory and Training goes through them.
  Tested in the real page (all sets, counts, rank combos, all Training modes): adjacency/grouping equal to a pure shuffle, chi-square of the first card p > 0.05.
  The answer keypads (suits, ranks, card list) stay in fixed order on purpose. The small "Version …" line at the bottom of the Memory tab shows which build runs: update its date when Memory changes.
- Memory layers: every option in Lebewesen (`PAO.p`) is a person, animal or character (no objects, places, food); every option in Objekt (`PAO.o`) is a thing you can hold or use (no places, plants, patterns, groups). No two first words of a layer share a picture. Words follow the major system (suit letter + consonant for A–10); J = suit sound (Jack Sparrow, Hercules, Lady Di, Clooney), Q ≈ "-een"/queen, K ≈ "-ing"/king. A chosen word that no longer exists falls back to the first option.
  Statistics are per card AND word: every Training answer stores the word it had (`logTr`, e[8]); the stats group by card|layer|word, so a new word starts fresh and the old word's
  numbers stay. `WH` in memory/index.html = history of every word-list change [time, 'layer.card', list before]: ADD AN ENTRY (or regenerate from git) whenever a list changes,
  so `fillWords` (one-time, `mem_wfix`) and `wordPic` stay right. fillWords gave old entries the word valid at their time (list then + Auswahl then from the Life journal).
- Memory pictures: beings and objects show real pictures (`Pics` in memory/index.html). `memory/picfiles.js` holds only ADDRESSES of Wikipedia/Wikimedia files (word -> path, optional crop
  `[path, cx, cy, side, cut]`), never picture files: most characters are copyrighted. The phone loads each once and keeps it in IndexedDB `mem_pics`; a changed entry reloads by itself. Look at every new picture (and its crop)
  before adding it. Words without a picture keep the emoji (list, training) or an empty seat (Publikum). Own photos: `mem_own.p.<word>` (240 px, in the backup), always win. Actions keep emojis.
- Memory tab Publikum (`renderCrowd`): 4 suits (order S D H C everywhere) x 13 rows of seats, words in `PICFILES.emoji` keep their emoji on the seat, ace at the stage, king at the back, line between 7 and 8 (low/high).
- Memory time (`mem_act` [day][T|M] ms) counts only after the first tap inside an exercise (Training card/answers, Memory start/cards), pauses after 60 s idle; shown at the top of both tabs and on the tile.
- `life-nav.js` – loaded FIRST in every module page (in `<head>`) and in the launcher (`data-home="off"`):
  - change journal (records written before the database is open are parked in `life.jq` and moved on the next start): wraps `localStorage.setItem/removeItem`, diffs old/new JSON and stores `{t,k,m,p,o,n}` in IndexedDB `life`/`journal`
    (`Life.journal(from,to)`, `Life.journalReplace(list)`). Skips code caches and bookkeeping fields (`SKIP_KEY`, `SKIP_FIELD`).
  - `window.Life`: shared helpers (dates, module data readers, goal logic: `auto`, `count`, `score`, `trainingDay` …).
  - reminders: `remindSync()` posts the plan to the worker `/remind` using the Gym settings `wUrl`/`wKey`/`wPush`.
  - home button (draggable, position in `life.nav.pos`): tap = back (a wobble < 14 px is still a tap; an unmoved pointercancel and a click also count),
    re-added if a module rebuilds its page, reset on pageshow (bfcache). View Transitions between pages.
- Modules = folders. Key prefixes decide the module (`Life.modOf`): `gym.*` (→ module `health`), `goals.*`, `mem_*`, `geschenke.*`, `lang.*`, `mentalist.*`, `dance.*`, else `life`.
  - `health/` – Health = copy of the public Gym app (training + Food tab for nutrition; see `health/CLAUDE.md`), loader fetches `health/app.js|css` from this repo (`DIR`).
    Data key stays `gym.v1` (same format as the public app). Keep it identical to the public app apart from the loader (REPO/DIR, localhost = local files),
    the shell name "Health", the life-nav script tag, the deep link `health/#food|stats|history|coach|settings`, and no backup of its own (see Backups below).
  - `care/` – Geschenke (gift planner), same loader pattern (`DIR = 'care/'`). Launcher tile = the next day of its "Demnächst" list (dated entries, birthdays, Adventskalender), e.g. "Weihnachten · 6 T.". Entries/people/advents carry `created`/`updated`, status changes a `statusLog`. Entry form "Wann?" (`setWhen`): either "Idee – ohne Datum" or "Genaues Datum" (year follows from the date). Ideas (`isIdea`: no date, not given) belong to the person only and show in every year (their `year` is kept but not shown); given gifts without a date stay with their year; an occasion with a known date switches to Datum. Status Idee → Geplant → Gekauft → Verpackt → Verschenkt (`READY` = verpackt/verschenkt). Demnächst: per day a head "Weihnachten · 5 Personen · 3/5 bereit", numbered person rows, gifts tap to the next status, ready people greyed and moved down, own order per day by drag & drop (`S.dayOrder[date] = [personId]`; the number drags at once, a 350 ms long press on the name too; `.crows` has `data-noswipe`), Names are unique (`nameKey`: trimmed, single spaces, case-insensitive); `migrate` trims names and `dedupePeople` merges same-name people (on load and after import: birthday/notes combined, entries move). All text fields are trimmed (`clean1`/`cleanText`); price must be a number ≥ 0, link a valid URL, names ≤ 40 and titles ≤ 80 chars; a wrong field gets `.bad`. "+ Person" (`openAddPeople`/`calAddSave`) puts people on that day without a gift (an empty entry, title '', shown as "noch nichts geplant – tippen"; new names create people), ✕ (`calRemove`) takes a person off that day (gifts become ideas of that year, empty placeholders are deleted). Person view order: coming days, Ideen, "Schon vorbei" (this year, folded), Andere Jahre (each folded).
  - `memory/` – Memory trainer, plain index.html.
  - `lang/`, `mentalist/`, `dance/` – practice modules: an index.html with `window.PRACTICE` (config) + `../practice.js` (engine, data format in its header).
    New practice module = new folder + config, add its name to `PRACTICE` in life-nav.js and a tile in index.html.
    Mentalist also has the body-language library (tabs Verhalten, Figuren, Körper; Üben = practice.js): `behaviors.js` = data (books, figures, cards, rules; how to add more is in its header),
    `draw.js` = own parametric SVG drawings, `library.js` = views, learning and photo import. Learning progress: `mentalist.lib.v1` (figure id `<book>:<n>`, never renumber).
    Copyright: this repo is public, so NO book text and NO book pictures here. Texts are own short summaries; the book's photos are chosen once on the phone:
    a ZIP with `<book>-<n>.jpg` (`zipPics`) or the book's PDF (`pdfJpegs`: figure n = n-th picture). They stay in IndexedDB `mentalist_pics` until another file is chosen (not in the backup; after a new install the file is chosen once more).
  - `goals/` – Goals = overview. Config `goals.config.v1` (= goals.json), progress `goals.v1` {weeks, ms, logs, days, ev}; `ev` = event log with timestamps.
    Habits are only counted from the modules (`Life.auto`, habit `app`: gym, boulder, activity:a|b, mobility, memory, lang[:ital], mentalist, dance);
    habits without `app` are ignored. Inputs here: milestones, week review, values no module records.
    Goals count from now on until the end of `year` (grid from this week to Dec of `year`). Week % = units done / sum of weekly targets (`Life.scoreParts`,
    each habit capped at its target); the Ziele tile shows "8 % Woche" + "2/25 erledigt". Goals also shows what the modules recorded this calendar year (`Life.yearStats`).
    Goals' render never leaves a blank page (error card instead).
- Backups: only the launcher's Backup tile (Shortcut "Life Save"): save, restore (Life backup or a module file) and per-module export. Health, Geschenke and Memory have no save, restore, export, copy/paste or backup banner of their own; their old backup fields are dropped on start.
  Exception (user's wish): Geschenke → Mehr has "Importieren (.json)" (`importJson`): old Geschenke export, Life module file or whole Life backup, MERGED by id (newer `updated`/`created` wins), never replaces.
  Backup code lives in life-nav.js (`Life.bk`: save, pick/verify, snapshot, grouped, keep), used by the tile and by a bar on every page:
  `life.backup.dirty` = first change since the last save (journal hook). Unsaved ≥ 10 min → bar "Nicht gesichert · Sichern"; after a save → bar "✓ Prüfen"
  (pick Life/data.json: token = newest save, every key of every module equal, journal complete → `life.backup.checked`; another save's token still passes when every module is equal, e.g. two saves within a minute; times shown with seconds). ✕ = 30 min later. No bar and no
  notification while a Health workout runs. Leaving the app unsaved → `Life.notify` (tag life-bk) once per unsaved period (`life.backup.notified`), push opens the launcher.
  `life.backup.*` is bookkeeping: not in backups (`keep`) and not journaled (`SKIP_KEY`).
- Every new input must carry a timestamp (like the Gym app). The journal covers everything anyway; new modules just include `../life-nav.js` first.
- `worker/` - the Life worker (`life-widget`, was the Gym worker). It sends ALL push notifications; titles are always "Life – <area>" (workout "Life – Health", reminders "Life – Ziele", backup "Life – Backup").
  Op numbers (`/next` presses) stay above the app's `ack` (`/state` raises `opSeq`), so a new worker never hands out numbers Health already counts as done (gym.v1 `wAck` came from the old Gym worker).
  `/sub` keeps only the newest subscription (so only Life gets pushes, not the old separate Gym app). `POST /notify {title,body,tag,url,at?,id?}` sends now or queues for `at` (ms; DO alarm, `arm()` = min of workout events and queue); `/notify/cancel {id}`, `/notify/list`.
  Setup is ONE place for all modules: launcher → 🔔 (dialog #wd). Stored in `life.widget` {url,key,push} (old Gym settings wUrl/wKey copied once);
  `Life.widgetConnect(url,key)` = POST /claim + push subscription on the ROOT service worker (sw.js has push/notificationclick) + /sub, and mirrors url/key into Gym settings (Health's migrate also reads Life.widget).
  Key: `Life.genKey()` (32 letters/digits). Without a KEY secret the worker takes the first /claim key (stored in the DO, `/rekey` changes it); with KEY that one counts.
  In pages: `Life.notify({...})` / `Life.notifyCancel(id)`, `Life.widgetTest()`. Cron every 15 min = `remindersDue` (evening: `eve.all` when the plan is from an earlier day,
  i.e. Life not opened today; a reminder counts as sent only if the push went out; none while a workout runs = snap from the app under 6 h old (`snapAt`): "Training today" then counts as done, the evening one waits). `Life.widgetCheck()` (does the worker accept Life's key; 🔔 shows it, plus "Link für Kurzbefehl kopieren" = `<url>/next?k=<key>`; Health during a workout shows a red bar `#lifeKey` on 401). `/remind/status` → {remind, sent, tick} for the 🔔 dialog's "Tägliche Erinnerungen" (`Life.remindStatus`). VAPID keys: `node worker/vapid.mjs`. ASCII only.
- `sw.js` – offline cache for the launcher, life-nav, practice.js and the static modules (network first with `cache:'no-cache'`, so pages and life-nav never mix versions). Bump `VERSION` when those change.
  Offline: all caches share the origin, so each service worker (sw.js, health/sw.js, care/sw.js) deletes ONLY its own old caches (prefix life-shell / gym-shell / geschenke-shell);
  health/ and care/ precache `../life-nav.js` too. Every page works offline after one online visit.

## Rules
- No personal data in the repo (no real names, goals, logs). `.gitignore` blocks `*.json` except examples and manifests.
- Commit only with the Life account's identity. Deploy = push to `live`. `node --check` every changed JS before pushing.

- Swipe back (life-nav.js): on every module page a swipe from left to right (≥90 px or fast) goes one step back: `window.lifeBack()` of the page first (returns true when it handled it; Geschenke: sheet → person → list), then an open `<dialog>`, then Health's `#modal` via `closeModal`; at the top level it does nothing (user wish: never into the launcher). The phone's own back swipe is neutralised by a history trap (each page pushes `{lifeTrap:1}` and re-pushes it on popstate). Do NOT turn launcher links into `location.replace`/script navigations: Geschenke's automatic Face ID on open needs a page reached by a real tap on a link (broke once). No indicator (user wish). Ignored when it starts on inputs, svg/canvas, `[data-noswipe]` or a sideways-scrolling row.
