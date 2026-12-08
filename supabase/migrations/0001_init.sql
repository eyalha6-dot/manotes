-- MaNotes schema: one user, rows owned by auth.uid().
create table if not exists public.notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('note','list')),
  title text not null default '',
  body text not null default '',
  items jsonb not null default '[]'::jsonb,
  color text not null default 'white',
  pinned boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reminders (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  due_at timestamptz not null,
  repeat text not null default 'none' check (repeat in ('none','daily','weekly','monthly')),
  alerts jsonb not null default '[0]'::jsonb,       -- minutes before due_at
  notified jsonb not null default '[]'::jsonb,      -- alert offsets already pushed for the current due_at
  done boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;
alter table public.reminders enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "own notes" on public.notes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own reminders" on public.reminders for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own push subs" on public.push_subscriptions for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.notes, public.reminders, public.push_subscriptions to authenticated;

create index if not exists reminders_due_idx on public.reminders (due_at) where not done and not deleted;
create index if not exists notes_user_idx on public.notes (user_id);
create index if not exists reminders_user_idx on public.reminders (user_id);
create index if not exists push_user_idx on public.push_subscriptions (user_id);

alter publication supabase_realtime add table public.notes, public.reminders;
