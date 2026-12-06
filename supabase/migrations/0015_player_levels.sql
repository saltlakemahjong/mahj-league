-- Batch D3: player levels and seating by skill level.
--
-- 1. player_levels: each club's list of levels (name, definition, order).
--    Every club starts with Beginner, Intermediate and Advanced. Existing clubs get them
--    here; new clubs get them automatically when the club is created.
-- 2. members.level_id: a person's level, or none ("No level").
-- 3. round_tables.mixed: a table seated "By skill level" that has more than one level on it.
--    Shown on the Admin seating screen only, never on phones or the TV.
-- 4. "skill" (By skill level) is allowed as a Round 1 seating method.
--
-- Same rules as before: the server reads and writes with the secret key and filters by
-- organization_id; the rules below protect the tables from the public key.
-- Safe to run more than once.

begin;

-- ---------- 1. Levels ----------
create table if not exists player_levels (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  definition text not null default '',
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists player_levels_org_name on player_levels (organization_id, lower(name));
create index if not exists player_levels_org on player_levels (organization_id, position);

-- The three default levels for one club (only if it has no levels yet).
create or replace function add_default_player_levels(org uuid) returns void
language sql security definer set search_path = public as $$
  insert into player_levels (organization_id, name, definition, position)
  select org, v.name, v.definition, v.position
  from (values
    ('Beginner', 'A player who is learning the tiles, basic rules, and how to build winning hands.', 1),
    ('Intermediate', 'A player who understands the rules, recognizes patterns, and uses strategy to improve their game.', 2),
    ('Advanced', 'A skilled player who confidently uses complex strategies, anticipates opponents'' moves, and makes calculated decisions to win.', 3)
  ) as v(name, definition, position)
  where not exists (select 1 from player_levels where organization_id = org);
$$;

-- Existing clubs.
select add_default_player_levels(id) from organizations;

-- New clubs (Platform "Create club", first-run setup, test scripts).
create or replace function organizations_default_levels() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform add_default_player_levels(new.id);
  return new;
end $$;
drop trigger if exists organizations_default_levels on organizations;
create trigger organizations_default_levels after insert on organizations
  for each row execute function organizations_default_levels();

-- ---------- 2. A person's level ----------
-- Deleting a level leaves its players with No level (the app asks where to move them first).
alter table members add column if not exists level_id uuid references player_levels(id) on delete set null;
create index if not exists members_level on members (level_id);

-- ---------- 3. Mixed tables ----------
alter table round_tables add column if not exists mixed boolean not null default false;

-- ---------- 4. "By skill level" seating ----------
alter table rounds drop constraint if exists rounds_seating_method_check;
alter table rounds add constraint rounds_seating_method_check
  check (seating_method in ('random','seeded','skill','rotation','ranked'));
alter table seasons drop constraint if exists seasons_round1_method_check;
alter table seasons add constraint seasons_round1_method_check
  check (round1_method in ('random','seeded','skill'));
alter table events drop constraint if exists events_round1_method_check;
alter table events add constraint events_round1_method_check
  check (round1_method in ('random','seeded','skill'));

-- ---------- Row Level Security ----------
-- Owners, Admins and Team members can read the levels. Only Owners and Admins change them.
-- (Team members can still set a player's level: that's editing a player.)
alter table player_levels enable row level security;
drop policy if exists levels_staff_read on player_levels;
create policy levels_staff_read on player_levels for select using (is_org_staff(organization_id));
drop policy if exists levels_admin_all on player_levels;
create policy levels_admin_all on player_levels for all
  using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));

grant all on player_levels to service_role;
grant execute on function add_default_player_levels(uuid) to service_role;

commit;
