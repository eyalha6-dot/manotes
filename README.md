# MaNotes

אפליקציה אישית לתזכורות, פתקים ורשימות (ובהמשך שעון, תחזית ועוזר AI). עברית מלאה, עובדת בטלפון ובמחשב ומסתנכרנת.

- **Frontend:** React + Vite, PWA (מתקינים מ־Safari דרך "הוסף למסך הבית").
- **Sync:** Supabase (Postgres + Realtime + Auth עם אימייל וסיסמה). בלי Supabase האפליקציה עובדת מקומית במכשיר בלבד.
- **Notifications:** Web Push. Edge Function `send-due-reminders` רצה כל דקה (pg_cron) ושולחת התראות לתזכורות שהגיע זמנן.

## Develop

```bash
npm install
cp .env.example .env.local   # optional: Supabase + VAPID keys
npm run dev
```

## Supabase setup

1. Run `supabase/migrations/0001_init.sql` in the SQL editor.
2. Deploy the function: `supabase functions deploy send-due-reminders --no-verify-jwt`.
   It generates its VAPID keys on first run and keeps them, plus a random cron secret, in `public.app_config` (service-role only).
3. Run `supabase/migrations/0002_cron.sql` (edit the project ref).
5. Auth → Providers → Email: keep enabled. For a single personal user you can turn off "Confirm email".

## Data model

- `notes` – note or checklist (`kind`), items as JSON, color, pinned.
- `reminders` – `due_at`, `repeat` (none/daily/weekly/monthly), `alerts` (minutes before; `-1` = evening before at 20:00), `notified` (alerts already pushed for the current occurrence).
- Rows are soft-deleted (`deleted = true`) so deletes sync and can be undone.

## Assistant (AI)
Edge function `assistant` (supabase/functions/assistant) calls Claude (`claude-opus-5-5`, effort low) with tools
create_reminder / add_to_list / create_note; the app applies the returned actions locally (with undo).
Needs the Edge Function secret `ANTHROPIC_API_KEY`. Only user ids listed in `app_config.assistant_users` may call it.

## Windows program (`desktop/`)

A native Windows window around the live site (Electron), so it shares the same account and stays in sync with the phone.
It runs in the tray next to the clock so reminders pop up as Windows notifications, starts with Windows, has a right-click menu and keeps its window size.
`.github/workflows/desktop.yml` builds `MaNotes-Setup.exe` on every change under `desktop/` and publishes it as a Release:
https://github.com/eyalha6-dot/manotes/releases/latest/download/MaNotes-Setup.exe
Bump `version` in `desktop/package.json` to ship a new version; installed copies update themselves. Changes to the site itself need no new installer.
