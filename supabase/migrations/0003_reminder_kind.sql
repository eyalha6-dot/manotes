-- Timers are stored as hidden reminders (kind = 'timer') so the push cron can ring them when the app is closed.
alter table public.reminders add column if not exists kind text not null default 'reminder' check (kind in ('reminder','timer'));
-- Run the push job every 20 seconds so timers ring close to on time.
select cron.alter_job((select jobid from cron.job where jobname = 'manotes-send-due-reminders'), schedule := '20 seconds');
