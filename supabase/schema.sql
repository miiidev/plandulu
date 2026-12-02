-- Assignment Divider: database schema
-- Run this ONCE in the Supabase SQL editor (Dashboard -> SQL Editor -> New query).
--
-- Design notes:
-- * The plan and the timetable are small "document" aggregates that are always
--   read and written whole by one owner, so they are stored as jsonb and
--   validated with Zod in the app. That keeps re-planning atomic (one upsert)
--   and avoids a dozen small tables.
-- * Row Level Security isolates users: every policy is owner-scoped.
-- * `anon` has no access at all.
-- * The ai_usage table has NO update or delete policy, so users cannot reset
--   their own daily AI request counter.

-- Keep updated_at fresh
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Tables
create table public.timetables (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint timetables_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint timetables_data_size check (octet_length(data::text) <= 100000)
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plans_data_is_object check (jsonb_typeof(data) = 'object'),
  constraint plans_data_size check (octet_length(data::text) <= 200000)
);
create index plans_user_updated_idx on public.plans (user_id, updated_at desc);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  model text,
  created_at timestamptz not null default now()
);
create index ai_usage_user_created_idx on public.ai_usage (user_id, created_at desc);

-- Triggers
create trigger timetables_set_updated_at before update on public.timetables
  for each row execute function public.set_updated_at();
create trigger plans_set_updated_at before update on public.plans
  for each row execute function public.set_updated_at();

-- At most 20 plans per user
create or replace function public.enforce_plan_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.plans where user_id = new.user_id) >= 20 then
    raise exception 'plan limit reached (20)';
  end if;
  return new;
end;
$$;
create trigger plans_limit before insert on public.plans
  for each row execute function public.enforce_plan_limit();

-- Row Level Security
alter table public.timetables enable row level security;
alter table public.plans enable row level security;
alter table public.ai_usage enable row level security;

create policy timetables_select_own on public.timetables for select to authenticated
  using (user_id = (select auth.uid()));
create policy timetables_insert_own on public.timetables for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy timetables_update_own on public.timetables for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy timetables_delete_own on public.timetables for delete to authenticated
  using (user_id = (select auth.uid()));

create policy plans_select_own on public.plans for select to authenticated
  using (user_id = (select auth.uid()));
create policy plans_insert_own on public.plans for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy plans_update_own on public.plans for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy plans_delete_own on public.plans for delete to authenticated
  using (user_id = (select auth.uid()));

create policy ai_usage_select_own on public.ai_usage for select to authenticated
  using (user_id = (select auth.uid()));
create policy ai_usage_insert_own on public.ai_usage for insert to authenticated
  with check (user_id = (select auth.uid()));
-- deliberately no update or delete policy on ai_usage

-- Privileges: nothing for anon; only what authenticated needs
revoke all on public.timetables, public.plans, public.ai_usage from anon;
grant select, insert, update, delete on public.timetables, public.plans to authenticated;
grant select, insert on public.ai_usage to authenticated;
