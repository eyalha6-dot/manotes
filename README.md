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
2. Generate VAPID keys: `npx web-push generate-vapid-keys`.
3. Deploy the function: `supabase functions deploy send-due-reminders --no-verify-jwt`
   and set secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mailto:…), `CRON_SECRET`.
4. Edit `supabase/migrations/0002_cron.sql` (project ref + `CRON_SECRET`) and run it.
5. Auth → Providers → Email: keep enabled. For a single personal user you can turn off "Confirm email".

## Data model

- `notes` – note or checklist (`kind`), items as JSON, color, pinned.
- `reminders` – `due_at`, `repeat` (none/daily/weekly/monthly), `alerts` (minutes before; `-1` = evening before at 20:00), `notified` (alerts already pushed for the current occurrence).
- Rows are soft-deleted (`deleted = true`) so deletes sync and can be undone.
