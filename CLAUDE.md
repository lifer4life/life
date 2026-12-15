# Life – development notes

Static PWAs, no build step, GitHub Pages from branch `live` of `Lifer4life/life`: https://lifer4life.github.io/life/

- `index.html` – launcher (3×3 grid of module tiles with a status line each, Backup dialog). German UI. The launcher never scrolls: the grid is sized to the free space (`.gw` container query).
- `life-nav.js` – loaded FIRST in every module page (in `<head>`) and in the launcher (`data-home="off"`):
  - change journal (records written before the database is open are parked in `life.jq` and moved on the next start): wraps `localStorage.setItem/removeItem`, diffs old/new JSON and stores `{t,k,m,p,o,n}` in IndexedDB `life`/`journal`
    (`Life.journal(from,to)`, `Life.journalReplace(list)`). Skips code caches and bookkeeping fields (`SKIP_KEY`, `SKIP_FIELD`).
  - `window.Life`: shared helpers (dates, module data readers, goal logic: `auto`, `count`, `score`, `trainingDay` …).
  - reminders: `remindSync()` posts the plan to the worker `/remind` using the Gym settings `wUrl`/`wKey`/`wPush`.
  - home button (draggable, position in `life.nav.pos`) and View Transitions between pages.
- Modules = folders. Key prefixes decide the module (`Life.modOf`): `gym.*` (→ module `health`), `goals.*`, `mem_*`, `geschenke.*`, `lang.*`, `mentalist.*`, `dance.*`, else `life`.
  - `health/` – Health = copy of the public Gym app (training + Food tab for nutrition; see `health/CLAUDE.md`), loader fetches `health/app.js|css` from this repo (`DIR`).
    Data key stays `gym.v1` (same format as the public app). Keep it identical to the public app apart from the loader (REPO/DIR, localhost = local files),
    the shell name "Health", the life-nav script tag, the deep link `health/#food|stats|history|coach|settings`, and no own iCloud backup:
    "Gym Save" is off (`migrate()` forces `icloudAuto=false`, `wipSave=0`; its UI is replaced by a pointer to the launcher's Backup tile = "Life Save").
  - `care/` – Geschenke (gift planner), same loader pattern (`DIR = 'care/'`). Entries/people/advents carry `created`/`updated`, status changes a `statusLog`.
  - `memory/` – Memory trainer, plain index.html.
  - `lang/`, `mentalist/`, `dance/` – practice modules: an index.html with `window.PRACTICE` (config) + `../practice.js` (engine, data format in its header).
    New practice module = new folder + config, add its name to `PRACTICE` in life-nav.js and a tile in index.html.
  - `goals/` – Goals = overview. Config `goals.config.v1` (= goals.json), progress `goals.v1` {weeks, ms, logs, days, ev}; `ev` = event log with timestamps.
    Habits are only counted from the modules (`Life.auto`, habit `app`: gym, boulder, activity:a|b, mobility, memory, lang[:ital], mentalist, dance);
    habits without `app` are ignored. Inputs here: milestones, week review, values no module records.
- Backups: only the launcher's Backup tile (Shortcut "Life Save"). Health, Geschenke and Memory have no own iCloud save shortcut or backup banner anymore (their old code paths are switched off, not deleted).
- Every new input must carry a timestamp (like the Gym app). The journal covers everything anyway; new modules just include `../life-nav.js` first.
- `worker/` – the Gym worker + `/remind` and a cron (`remindersDue`). ASCII only.
- `sw.js` – offline cache for the launcher, life-nav, practice.js and the static modules. Bump `VERSION` when those change.

## Rules
- No personal data in the repo (no real names, goals, logs). `.gitignore` blocks `*.json` except examples and manifests.
- Commit only with the Life account's identity. Deploy = push to `live`. `node --check` every changed JS before pushing.
