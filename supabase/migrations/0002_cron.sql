-- Server-only settings (VAPID keys, cron secret). RLS on with no policies: only service_role can read.
create table if not exists public.app_config (key text primary key, value text not null);
alter table public.app_config enable row level security;
revoke all on public.app_config from anon, authenticated;
insert into public.app_config (key, value)
values ('cron_secret', encode(extensions.gen_random_bytes(24), 'hex'))
on conflict (key) do nothing;

-- Run the push sender every minute. Replace PROJECT_REF.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('manotes-send-due-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/send-due-reminders',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-secret', (select value from public.app_config where key = 'cron_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 30000);
$$);
