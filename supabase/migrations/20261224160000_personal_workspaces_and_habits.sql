-- Signup now asks what TaskFlow is for.
--   Personal     -> a one-person workspace (kind = 'personal') that opens the personal portal (habit tracker).
--   Organisation -> a team workspace (kind = 'team'), and the admin picks its hierarchy:
--                   'admin_manager_employee' (three levels) or 'admin_employee' (no managers).
-- Existing workspaces are teams with three levels, so nothing changes for them.

alter table public.organizations add column if not exists kind text not null default 'team';
alter table public.organizations drop constraint if exists organizations_kind_check;
alter table public.organizations add constraint organizations_kind_check check (kind in ('team', 'personal'));

alter table public.organizations add column if not exists hierarchy text not null default 'admin_manager_employee';
alter table public.organizations drop constraint if exists organizations_hierarchy_check;
alter table public.organizations add constraint organizations_hierarchy_check
  check (hierarchy in ('admin_manager_employee', 'admin_employee'));

comment on column public.organizations.kind is
  'team = shared workspace with roles; personal = one person''s own space (personal portal). Personal workspaces cannot be joined.';
comment on column public.organizations.hierarchy is
  'Roles a team workspace uses: admin_manager_employee, or admin_employee (the manager role is not offered).';

-- ─────────────────────────────────────────────────────────────────────────────
-- Habit tracker (personal portal). A new account starts with no habits; the person adds the ones they want.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.habits (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  icon        text not null default '✅' check (char_length(icon) <= 16),
  category    text not null default 'Custom' check (char_length(category) <= 30),
  catalog_key text check (char_length(catalog_key) <= 40),   -- null for habits the person typed in themselves
  -- check = done or not · count = an amount against a daily goal (8 glasses) · mood = a 1-5 scale filled with emoji
  kind        text not null default 'check' check (kind in ('check', 'count', 'mood')),
  unit        text not null default '' check (char_length(unit) <= 16),
  goal        integer not null default 1 check (goal between 1 and 10000),
  color       text not null default 'terracotta' check (char_length(color) <= 20),
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists idx_habits_profile on public.habits (profile_id, position, created_at);
-- The same suggested habit cannot be added twice.
create unique index if not exists habits_profile_catalog_unique on public.habits (profile_id, catalog_key) where catalog_key is not null;

create table if not exists public.habit_checkins (
  habit_id    uuid not null references public.habits(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  day         date not null,
  value       integer not null default 1 check (value between 1 and 100000),   -- 1 for check, the amount for count, 1-5 for mood
  created_at  timestamptz not null default now(),
  primary key (habit_id, day)
);
create index if not exists idx_habit_checkins_profile_day on public.habit_checkins (profile_id, day);

-- Read and written only through the API (service role), like the other per-user tables.
alter table public.habits enable row level security;
alter table public.habit_checkins enable row level security;
grant all on public.habits to service_role, postgres;
grant all on public.habit_checkins to service_role, postgres;

notify pgrst, 'reload schema';
