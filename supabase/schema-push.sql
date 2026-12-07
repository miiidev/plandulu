-- Phase 2, feature F9: real reminders (Web Push).
--
-- Run ONCE in the Supabase SQL editor (same process as supabase/schema.sql).
-- The service worker + subscription table + cron sender only work after:
--   1. This file is run.
--   2. The cron secret is stored in the database (step at the bottom).
--   3. VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT / CRON_SECRET
--      are set as server-side env secrets (never in the repo).
--
-- NOTE: the service-role key is NEVER used anywhere. The only cross-user
-- surface is the two SECURITY DEFINER functions below, both guarded by the
-- cron secret and scoped to exactly the rows the sender needs.

-- One row per browser subscription. RLS: users manage only their own rows.
create table if not exists public.push_subscriptions (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, endpoint)
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage their own push subscriptions" on public.push_subscriptions;
create policy "Users manage their own push subscriptions"
  on public.push_subscriptions for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- Locked-down private schema for server-only secrets (PostgREST never
-- exposes the `private` schema, and anon/authenticated have zero grants).
-- Hosted Supabase (Postgres 15+) blocks `ALTER DATABASE ... SET` for
-- non-superusers, so storing the secret here works on every project.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.app_secrets (
  name text primary key,
  value text not null
);

alter table private.app_secrets enable row level security;
revoke all on table private.app_secrets from public, anon, authenticated;

-- Cron sender read: every not-done session scheduled for TODAY (in
-- Malaysian time), joined with each user's push subscriptions. The route
-- filters by the "starts within N minutes" window (pure, unit-tested).
create or replace function public.due_soon_sessions(p_secret text)
returns table (
  endpoint text,
  p256dh text,
  auth text,
  plan_id uuid,
  plan_title text,
  session_id text,
  session_date text,
  session_start text,
  session_end text,
  step_title text
)
language sql
security definer
set search_path = public, private
as $$
  select
    ps.endpoint,
    ps.p256dh,
    ps.auth,
    p.id as plan_id,
    p.title as plan_title,
    sess->>'id' as session_id,
    sess->>'date' as session_date,
    sess->>'start' as session_start,
    sess->>'end' as session_end,
    step->>'title' as step_title
  from public.push_subscriptions ps
  join public.plans p on p.user_id = ps.user_id
  cross join lateral jsonb_array_elements(p.data->'steps') as step
  cross join lateral jsonb_array_elements(step->'sessions') as sess
  where
    exists (
      select 1
      from private.app_secrets s
      where s.name = 'cron_secret' and s.value = p_secret
    )
    and (sess->>'done')::boolean is distinct from true
    and (sess->>'date') = to_char(
      (now() at time zone 'Asia/Kuala_Lumpur')::date, 'YYYY-MM-DD')
    and exists (
      select 1
      from public.plans p2
      where p2.id = p.id and p2.user_id = ps.user_id
    );
$$;

-- Subscription cleanup: when a push endpoint is gone (404/410), the sender
-- removes the dead row. Guarded by the same secret.
create or replace function public.remove_push_subscription(
  p_secret text,
  p_endpoint text
)
returns void
language sql
security definer
set search_path = public, private
as $$
  delete from public.push_subscriptions
  where exists (
      select 1
      from private.app_secrets s
      where s.name = 'cron_secret' and s.value = p_secret
    )
    and endpoint = p_endpoint;
$$;

-- ============================================================================
-- OWNER STEP (after deploying): store the cron secret in the database, using
-- the SAME value as the CRON_SECRET env secret. Run in the SQL editor,
-- replacing <CRON_SECRET> (do NOT commit it anywhere):
--
--   insert into private.app_secrets (name, value)
--   values ('cron_secret', '<CRON_SECRET>')
--   on conflict (name) do update set value = excluded.value;
--
-- Verify (should return 0 rows, not an error):
--   select count(*) from public.due_soon_sessions('wrong-secret');
-- ============================================================================
