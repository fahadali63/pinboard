-- ════════════════════════════════════════════════════════════════════
-- Pinboard schema. Run once in Supabase → SQL Editor → New query → Run.
-- Safe to re-run: every statement is idempotent.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Profiles ─────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  timezone text not null default 'UTC',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email))
  on conflict (id) do nothing;
  insert into public.reminder_lists (user_id, name, color, sort)
  values (new.id, 'Reminders', 'brass', 0), (new.id, 'Groceries', 'green', 1);
  insert into public.folders (user_id, name, sort) values (new.id, 'Notes', 0);
  return new;
end $$;

-- ── Folders & notes ──────────────────────────────────────────────────
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  parent_id uuid references public.folders on delete cascade,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  folder_id uuid references public.folders on delete set null,
  title text not null default '',
  content jsonb,                        -- TipTap document
  plain text not null default '',       -- searchable text (incl. OCR + transcripts)
  color text,                           -- Keep-style card colour key
  labels text[] not null default '{}',
  pinned boolean not null default false,
  archived boolean not null default false,
  trashed_at timestamptz,
  locked boolean not null default false,
  cipher text,                          -- AES-GCM payload when locked (content/plain cleared)
  paper text not null default 'plain',  -- plain | lined | grid | dotted
  preview jsonb,                        -- small summary for Board cards (checklist, scan, sketch)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notes_user_updated on public.notes (user_id, updated_at desc);
create index if not exists notes_search on public.notes
  using gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(plain,'')));

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  note_id uuid references public.notes on delete cascade,
  kind text not null default 'file',    -- file | image | scan | audio
  name text not null default '',
  mime text,
  size bigint,
  path text not null,                   -- storage path in bucket "attachments"
  text_content text,                    -- OCR text or audio transcript
  created_at timestamptz not null default now()
);

-- ── Reminders ────────────────────────────────────────────────────────
create table if not exists public.reminder_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  color text not null default 'blue',
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  list_id uuid references public.reminder_lists on delete set null,
  note_id uuid references public.notes on delete set null,
  parent_id uuid references public.reminders on delete cascade,
  title text not null,
  notes text,
  due_at timestamptz,
  all_day boolean not null default false,
  repeat jsonb,                         -- {freq, interval, days?, until?}
  early_minutes int not null default 0,
  priority smallint not null default 0, -- 0 none · 1 low · 2 medium · 3 high
  flagged boolean not null default false,
  tags text[] not null default '{}',
  url text,
  completed_at timestamptz,
  notified_at timestamptz,
  early_notified_at timestamptz,
  source text not null default 'app',   -- app | voice
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reminders_due on public.reminders (due_at) where completed_at is null;

-- ── Dates ──────────────────────────────────────────────────────────────
create table if not exists public.dates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null,
  type text not null default 'other',   -- birthday | anniversary | milestone | other
  date date not null,
  yearly boolean not null default true,
  know_year boolean not null default true,
  notes text,
  alerts jsonb,                         -- [{days, time}] or null for defaults
  legacy_id text,
  created_at timestamptz not null default now()
);

create table if not exists public.alerts_sent (
  user_id uuid not null references auth.users on delete cascade,
  key text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ── Delivery ─────────────────────────────────────────────────────────
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- Create the trigger now that every table it touches exists
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── updated_at ───────────────────────────────────────────────────────
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists notes_touch on public.notes;
create trigger notes_touch before update on public.notes for each row execute function public.touch_updated_at();
drop trigger if exists reminders_touch on public.reminders;
create trigger reminders_touch before update on public.reminders for each row execute function public.touch_updated_at();

-- ── Row level security: every row belongs to its owner only ──────────
do $$
declare t text;
begin
  foreach t in array array['folders','notes','attachments','reminder_lists','reminders','dates','alerts_sent','push_subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
alter table public.profiles enable row level security;
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());

-- ── Realtime: WhatsApp-created items appear in the open app instantly ─
do $$
declare t text;
begin
  foreach t in array array['notes','reminders','folders','reminder_lists','dates','attachments'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ── Storage: private bucket, each user owns the folder named by their id ─
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400)
on conflict (id) do update set file_size_limit = excluded.file_size_limit;
update storage.buckets set allowed_mime_types = array[
  'image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif',
  'application/pdf','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/aac','audio/wav','audio/x-m4a',
  'video/mp4','video/quicktime','text/plain','text/csv','application/zip',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'
] where id = 'attachments';

drop policy if exists "attachments own folder" on storage.objects;
create policy "attachments own folder" on storage.objects for all
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);

-- ── Columns added after the first release (safe on existing databases) ─
alter table public.notes add column if not exists preview jsonb;


-- ── Daily AI quota (assistant + vision calls) ───────────────────────
create table if not exists public.api_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  kind text not null,
  count int not null default 0,
  primary key (user_id, day, kind)
);
alter table public.api_usage enable row level security;
drop policy if exists own_rows on public.api_usage;
create policy own_rows on public.api_usage for select using (user_id = auth.uid());

-- Called by the server as the signed-in user. Counts per kind; false once today's count reaches p_limit.
create or replace function public.take_quota(p_kind text, p_limit int) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); total int;
begin
  if uid is null then return false; end if;
  select coalesce(sum(count), 0) into total from public.api_usage
   where user_id = uid and kind = p_kind and day = (now() at time zone 'utc')::date;
  if total >= p_limit then return false; end if;
  insert into public.api_usage (user_id, kind, count) values (uid, left(p_kind, 20), 1)
  on conflict (user_id, day, kind) do update set count = public.api_usage.count + 1;
  return true;
end $$;
revoke all on function public.take_quota(text, int) from public, anon;
grant execute on function public.take_quota(text, int) to authenticated;
drop function if exists public.bump_usage(uuid, text, int);

-- ── Smart search: one embedding per note, reminder and date ─────────
create extension if not exists vector with schema extensions;
create table if not exists public.embeddings (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('note', 'reminder', 'date')),
  item_id uuid not null,
  hash text not null,
  embedding extensions.vector(768) not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, item_id)
);
alter table public.embeddings enable row level security;
drop policy if exists own_rows on public.embeddings;
create policy own_rows on public.embeddings for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Runs as the caller, so row level security keeps results to their own items.
create or replace function public.match_items(query_embedding extensions.vector(768), match_count int, min_similarity float)
returns table (kind text, item_id uuid, similarity float)
language sql stable security invoker set search_path = public, extensions as $$
  select e.kind, e.item_id, 1 - (e.embedding <=> query_embedding) as similarity
  from public.embeddings e
  where e.user_id = auth.uid() and 1 - (e.embedding <=> query_embedding) >= min_similarity
  order by e.embedding <=> query_embedding
  limit least(match_count, 50);
$$;
revoke all on function public.match_items(extensions.vector, int, float) from public, anon;
grant execute on function public.match_items(extensions.vector, int, float) to authenticated;

-- ── Who may create an account ───────────────────────────────────────
-- Add emails with: insert into public.app_allowlist values ('you@example.com');
-- While the table is empty anyone can sign up. Nobody can read it through the API.
create table if not exists public.app_allowlist (email text primary key);
alter table public.app_allowlist enable row level security;
create or replace function public.enforce_allowlist() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.app_allowlist)
     and not exists (select 1 from public.app_allowlist where lower(email) = lower(new.email)) then
    raise exception 'This Pinboard is private. Ask the owner to add your email.';
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_allowlist on auth.users;
create trigger on_auth_user_allowlist before insert on auth.users
  for each row execute function public.enforce_allowlist();

-- ── Removed features (safe on databases that never had them) ────────
drop trigger if exists profiles_protect on public.profiles;
drop function if exists public.protect_profile();
drop table if exists public.wa_messages;
alter table public.profiles drop column if exists whatsapp_number;
alter table public.profiles drop column if exists wa_last_inbound;

-- ── Table access for the API (newer projects no longer grant this automatically) ─
-- Signed-in users get table access; row level security above limits them to their own rows.
-- Logged-out visitors (anon) get nothing. The server uses service_role.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
revoke all on all tables in schema public from anon;

-- ── Calendar feed: a private link calendar apps subscribe to ─────────
-- Only a hash of the link's token is stored. Turning the link off or making a new one deletes the old row.
create table if not exists public.calendar_links (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.calendar_links enable row level security;
drop policy if exists own_rows on public.calendar_links;
create policy own_rows on public.calendar_links for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Called with the link's token, without sign-in. Returns only titles and times of that person's
-- open reminders and their dates: no notes, no note text, nothing else.
create or replace function public.calendar_feed(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare uid uuid;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 128 then return null; end if;
  select user_id into uid from public.calendar_links
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if uid is null then return null; end if;
  return jsonb_build_object(
    'reminders', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'due_at', due_at, 'all_day', all_day, 'repeat', repeat, 'updated_at', updated_at))
      from public.reminders where user_id = uid and due_at is not null and parent_id is null and completed_at is null), '[]'::jsonb),
    'dates', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'type', type, 'date', date, 'yearly', yearly))
      from public.dates where user_id = uid), '[]'::jsonb)
  );
end $$;
revoke all on function public.calendar_feed(text) from public;
grant execute on function public.calendar_feed(text) to anon, authenticated;
grant select, insert, update, delete on public.calendar_links to authenticated;
