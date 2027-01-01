# Life

A personal launcher for small iPhone web apps. Start screen = a grid of modules; each module is its own app in its own folder
and opens full screen. The round button in every module (drag it anywhere) leads back to the grid.

| Module | Folder | What |
|---|---|---|
| Health | `health/` | Training + Ernährung (Food tab): the public Gym app with calories, macros, scan, coach |
| Memory | `memory/` | Memory trainer |
| Sprachen | `lang/` | The tile opens the installed Babbel app (`babbel://`); back in Life a card logs the minutes. `lang/` = practice log per language (minutes, kind, note), level A1–C2 with history, goals per language |
| Mentalist | `mentalist/` | Body-language library (cards, figure grid with learning mode, tappable body model; book photos only from your own ZIP or PDF, on the device), practice log + techniques for body language, verbal skills, lip reading |
| Tanz | `dance/` | Shuffle, Russian dance: practice log + moves |
| Geschenke | `care/` | Gift planner |
| Ziele | `goals/` | Overview only: weekly habits counted from the modules, quarterly milestones, best values, year grid, daily reminders. Your goals come from your own `goals.json` (format: `goals/goals.example.json`) |
| Lesen | – | Opens the installed Readest app (`readest://`); reading time = time away from Life |
| Backup | launcher | One data.json with everything |

All data stays on the device (localStorage + IndexedDB). Nothing is sent anywhere, except what you set up yourself:
the Gym home-screen server (your own Cloudflare worker, `worker/`) for workout notifications and daily reminders.

## Data and backups
- **One data.json** (Backup tile): `{app:'life', modules:{health, memory, lang, mentalist, dance, care, goals, life}, journal:[…]}`.
- **Journal**: every change in every module is recorded with its time (`life-nav.js`): key, field path, old and new value.
  So statistics can be made over everything later.
- **Single module export** (for development, the coach, or just to look at): in the module's own format, for a date range
  (two sliders: from the first data to today), plus that module's journal as `_journal`.
- **Restore** takes a Life backup or a single module file.

Setup: see `SETUP.md`.
