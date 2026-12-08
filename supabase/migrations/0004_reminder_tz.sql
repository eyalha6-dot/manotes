-- Each reminder remembers the device time zone it was saved in, so "evening before at 20:00"
-- and repeats follow the user's real zone (Eyal's phone is on Europe/Paris).
alter table public.reminders add column if not exists tz text;
update public.reminders set tz = 'Europe/Paris' where tz is null;
