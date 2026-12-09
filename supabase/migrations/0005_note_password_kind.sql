-- Passwords category in Notes: entries are notes with kind = 'password'.
-- Fields live in notes.items as [{ id, label, text, secret, done }]; rows stay private per user via the existing RLS policy.
alter table public.notes drop constraint if exists notes_kind_check;
alter table public.notes add constraint notes_kind_check check (kind in ('note','list','password'));
