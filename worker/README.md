# Life worker (notifications + home-screen buttons)

Your own free Cloudflare Worker (`worker.js`, name `life-widget`). It sends ALL notifications of Life as Web Push
(title "Life – Gym", "Life – Ziele", "Life – Backup" …) and holds only the workout in progress for the home-screen button.
- any page of Life can send a notification now or at a set time: `Life.notify({title, body, at})` → `POST /notify`
  (planned ones go out to the second through the worker's alarm; `/notify/cancel`, `/notify/list`)
- workout: the answer to each button press, rest notifications 10 s before and at the end, "you can lock the phone"
- the cron (every 15 min) sends the daily reminders from your goals
Only the app that turned notifications on last gets them (Life), so the old separate Gym app gets none.

## Server (once, on your PC)
1. In this folder: `npx wrangler@4 login`, then `npx wrangler@4 deploy`. Address: `https://life-widget.<your-subdomain>.workers.dev`.
2. Secrets (`npx wrangler@4 secret put NAME`, paste the value):
   - `KEY` is optional: without it, Life sets the key itself (launcher → 🔔 → "Key erzeugen" → "Verbinden"; the first key wins).
   - `VAPID_PRIVATE` and `VAPID_PUBLIC`: run `node vapid.mjs` here and paste the two lines it prints.
   - `PC_KEY` only if you use the coach bridge on your PC (point the bridge at the new address too).

## App
Life launcher → 🔔: server address, "Key erzeugen", "Verbinden & Mitteilungen an" (only in Life opened from the
home screen, iOS 16.4+), then "Test-Mitteilung senden". One setup for all modules; Health uses the same.

## Shortcut
- **Gym Next**: Get Contents of URL `…/next?k=KEY`, Method POST. Nothing else: the answer comes as a notification
  from Life (title "Life – Gym", then the exercise and what happened, last line "Next = …").
  Remove a **Show Notification** action if your Shortcut still has one, otherwise every message comes twice
  (the second one from Shortcuts).

Add it as a Shortcuts widget to the home screen (or as a control in Control Center / on the lock screen).

Optional, not needed for the workout: **Gym Status** = Get Contents of URL `…/status?k=KEY` (GET) → Show Notification.

`scriptable-widget.js` is an optional info widget for the Scriptable app (iOS refreshes it only now and then).

## Daily reminders (Goals)
`wrangler.toml` has a cron trigger (every 15 min). If your goals.json has `reminders` (`train`, `evening`, `eveningHabits`),
the app sends the plan for the next days and the habits still open today to `/remind`, and the server sends
"Training today: …" at `train` on training days and "Still open today: …" at `evening`. Redeploy once after updating:
`npx wrangler@4 deploy` in this folder.
