-- "Claude" tab: an inbox of notes + screenshots Eyal leaves for Claude, one tile per Claude project (+ General).
-- Claude sessions read/close items through the Supabase connector (see claude_inbox_open below).
create table if not exists public.claude_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  slug text not null,
  is_general boolean not null default false,
  sort int not null default 100,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);
create table if not exists public.claude_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  project_id uuid not null references public.claude_projects(id) on delete cascade,
  body text not null default '',
  -- [{ "path": "<user>/<uuid>.jpg", "w": 1200, "h": 800 }] in the public bucket claude-inbox
  images jsonb not null default '[]'::jsonb,
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  -- what Claude did (shown under the entry in the app)
  claude_note text,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.claude_projects enable row level security;
alter table public.claude_inbox enable row level security;
create policy "own claude projects" on public.claude_projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own claude inbox" on public.claude_inbox for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create index if not exists claude_inbox_project on public.claude_inbox(project_id, status);
create index if not exists claude_inbox_user on public.claude_inbox(user_id);
alter publication supabase_realtime add table public.claude_projects, public.claude_inbox;

-- Images: public bucket (Claude sessions open them by URL); names are random UUIDs under the user's folder,
-- and nobody but the owner can list or write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('claude-inbox', 'claude-inbox', true, 10485760, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;
create policy "claude inbox own read" on storage.objects for select to authenticated
  using (bucket_id = 'claude-inbox' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "claude inbox own write" on storage.objects for insert to authenticated
  with check (bucket_id = 'claude-inbox' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "claude inbox own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'claude-inbox' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- For Claude (service role via the connector): open items with full image URLs, oldest first.
create or replace view public.claude_inbox_open with (security_invoker = true) as
select i.id, p.name as project, p.slug, i.body,
  coalesce((select jsonb_agg('https://zfrpoeduvarltcahystz.supabase.co/storage/v1/object/public/claude-inbox/' || (img->>'path'))
            from jsonb_array_elements(i.images) img), '[]'::jsonb) as image_urls,
  i.created_at
from public.claude_inbox i join public.claude_projects p on p.id = i.project_id
where i.status = 'open' and not i.deleted and not p.deleted
order by i.created_at;
revoke all on public.claude_inbox_open from anon;

-- 2026-12-14: optional app icon per project (site path like claude-logos/x.png, or a full URL)
alter table public.claude_projects add column if not exists logo text;
