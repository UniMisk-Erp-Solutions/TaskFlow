-- Every account gets one of 100 stick-figure avatars (head and shoulders), chosen when the profile is created and
-- kept for good. The app draws design N from its library (frontend/src/components/StickFigure.jsx).
--
-- How a design is chosen: start from the design the app would derive from the user's id (FNV-1a hash of the id,
-- modulo 100, the same as StickFigure's fallback), so screens that only know the id still show the right figure in
-- almost every case. If someone in the same organisation already has that design, take the next free one; when all
-- 100 are taken, take the least used, so teammates look different for as long as possible.

alter table public.profiles add column if not exists stick_figure smallint
  check (stick_figure between 0 and 99);

-- FNV-1a over the id's characters, kept to 32 bits: identical to hash() in StickFigure.jsx for ASCII ids (UUIDs).
create or replace function public.stick_figure_hash(seed text)
returns bigint
language plpgsql immutable
as $$
declare
  h bigint := 2166136261;
  i int;
begin
  for i in 1..coalesce(length(seed), 0) loop
    h := ((h # ascii(substr(seed, i, 1))) * 16777619) % 4294967296;
  end loop;
  return h;
end;
$$;

create or replace function public.pick_stick_figure(user_id uuid, org uuid)
returns smallint
language plpgsql stable
set search_path = public
as $$
declare
  preferred int := (public.stick_figure_hash(user_id::text) % 100)::int;
  candidate int;
  step int;
begin
  if org is null then
    return preferred;
  end if;
  -- The preferred design, or the next one along that nobody in the organisation has yet.
  for step in 0..99 loop
    candidate := (preferred + step) % 100;
    if not exists (
      select 1 from profiles p where p.org_id = org and p.stick_figure = candidate and p.id <> user_id
    ) then
      return candidate;
    end if;
  end loop;
  -- All 100 in use: the least used, counting from the preferred design so ties still spread out.
  select d into candidate
  from generate_series(0, 99) as d
  left join profiles p on p.org_id = org and p.stick_figure = d and p.id <> user_id
  group by d
  order by count(p.id), (d - preferred + 100) % 100
  limit 1;
  return candidate;
end;
$$;

-- New profiles get a design as they are created; a profile that joins an organisation without one gets it then.
create or replace function public.assign_stick_figure()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.stick_figure is null then
    new.stick_figure := public.pick_stick_figure(new.id, new.org_id);
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_assign_stick_figure on public.profiles;
create trigger profiles_assign_stick_figure
  before insert or update of org_id on public.profiles
  for each row execute function public.assign_stick_figure();

-- Existing accounts: oldest first, so long-standing members keep the design they have been seeing.
do $$
declare
  r record;
begin
  for r in select id, org_id from public.profiles where stick_figure is null order by created_at nulls last, id loop
    update public.profiles set stick_figure = public.pick_stick_figure(r.id, r.org_id) where id = r.id;
  end loop;
end;
$$;
