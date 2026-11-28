-- ════════════════════════════════════════════════════════════════════
-- Keepsake schema. Run once in Supabase → SQL Editor → New query → Run.
-- Safe to re-run: every statement is idempotent.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Profiles ─────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  timezone text not null default 'UTC',
  whatsapp_number text unique,          -- digits only, with country code, e.g. 919876543210
  wa_last_inbound timestamptz,          -- WhatsApp only allows free-form replies within 24h of this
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
  values (new.id, 'Reminders', 'blue', 0), (new.id, 'Shopping', 'green', 1);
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
  source text not null default 'app',   -- app | voice | whatsapp
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reminders_due on public.reminders (due_at) where completed_at is null;

-- ── Special days (Keepsake) ──────────────────────────────────────────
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

create table if not exists public.wa_messages (
  id text primary key,                  -- WhatsApp message id (dedupes Meta retries)
  user_id uuid references auth.users on delete cascade,
  from_number text,
  body text,
  reply text,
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
  foreach t in array array['folders','notes','attachments','reminder_lists','reminders','dates','alerts_sent','push_subscriptions','wa_messages'] loop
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
values ('attachments', 'attachments', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "attachments own folder" on storage.objects;
create policy "attachments own folder" on storage.objects for all
  using (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'attachments' and (storage.foldername(name))[1] = auth.uid()::text);
