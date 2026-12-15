# Life – setup

1. Create the GitHub account and a **public** repo `life` (Pages needs public on a free account; the code contains no personal data).
2. Push this folder to branch `live` (the account name `Lifer4life` is already in the loaders `health/` and `care/`).
3. Repo → Settings → Pages → branch `live`, `/ (root)`. The app: `https://lifer4life.github.io/life/` (modules in `health/`, `memory/`, `lang/`, `mentalist/`, `dance/`, `care/`, `goals/`).
4. iPhone: open the URL in Safari → Share → Add to Home Screen. Then Backup tile → Wiederherstellen, once per file:
   your Gym `data.json`, the Memory backup, the Geschenke backup and your `goals.json`.
   From then on one Life backup (data.json) holds everything, plus the change journal.
5. Worker (`worker/`, name `life-widget`): `npx wrangler@4 deploy` with this account's Cloudflare login, set the secrets as in
   `widget/README.md`, then Settings → Home-screen buttons in the app. The cron in `wrangler.toml` sends the daily reminders.
6. iCloud Shortcut "Life Save": a copy of "Gym Save" that saves the clipboard to `iCloud Drive/Life/data.json` (+ a dated copy in `Life/backups/`).
   The Backup tile uses it. Health has no backup of its own anymore; "Gym Save" is not used.
