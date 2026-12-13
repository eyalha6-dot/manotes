-- Calendar tab: subscribed calendars (e.g. an iCloud "public calendar" webcal link), private per user.
-- The link itself is a secret-ish URL, so it lives only here (never in the public repo).
create table if not exists public.calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  url text not null,
  name text not null default '',
  color text not null default '',
  created_at timestamptz not null default now()
);
alter table public.calendar_feeds enable row level security;
create policy "own calendar feeds" on public.calendar_feeds for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create index if not exists calendar_feeds_user on public.calendar_feeds(user_id);
