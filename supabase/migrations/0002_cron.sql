-- Run the push sender every minute. Replace PROJECT_REF and CRON_SECRET before running.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'manotes-send-due-reminders',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/send-due-reminders',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','CRON_SECRET'),
    body := '{}'::jsonb
  );
  $$
);
