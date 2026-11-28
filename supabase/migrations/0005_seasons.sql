-- Piece 5: Seasons.
-- Structure (CLAUDE.md): Club > League > Season > Night > Round.
-- The table "events" is a League (or later a Tournament). "sessions" are Nights.
-- Every setting that can change from season to season now lives on the season.
-- Same pattern as 0002: the server reads/writes with the secret key and
-- filters by organization_id; RLS keeps the public key out.

create table seasons (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,      -- the league
  number int not null,                                                  -- 1, 2, 3... within the league
  name text not null,                                                   -- e.g. "Winter 2027"
  start_date date not null,
  frequency text not null default 'weekly' check (frequency in ('weekly','every_2_weeks','monthly')),
  nights_count int not null default 10 check (nights_count between 1 and 52),
  -- Night settings
  rounds_per_session int not null default 2 check (rounds_per_session between 1 and 6),
  round_minutes int not null default 60 check (round_minutes between 5 and 240),
  games_counted int not null default 3 check (games_counted between 1 and 10),
  -- Scoring (NMJL default preset; every value editable). Keys match lib/games.ts ScoringRules.
  scoring jsonb not null default
    '{"self_pick_bonus":10,"jokerless_bonus":10,"throw_penalty_low":10,"throw_penalty_high":20,"wall_game_points":10,"max_games":4}',
  auto_confirm_minutes int not null default 5 check (auto_confirm_minutes between 1 and 60),
  -- Seating
  round1_method text not null default 'random' check (round1_method in ('random','seeded')),
  seating_method text not null default 'rotation' check (seating_method in ('rotation','ranked')),
  avoid_repeats boolean not null default true,
  status text not null default 'active' check (status in ('active','ended')),
  copied_from_season_id uuid references seasons(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, number)
);
create index seasons_org on seasons (organization_id);

-- Who plays in a season. The roster and sub pool stay club-wide (members).
create table season_registrations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  season_id uuid not null references seasons(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (season_id, member_id)
);

-- Nights belong to a season. 'scheduled' = planned, not open for check-in yet.
alter table sessions add column season_id uuid references seasons(id) on delete cascade;
alter table sessions drop constraint if exists sessions_status_check;
alter table sessions add constraint sessions_status_check check (status in ('scheduled','check_in','live','closed'));

-- ---------- Move existing data: every league gets "Season 1" ----------
-- It takes the league's current settings, its nights and its players.
insert into seasons (organization_id, event_id, number, name, start_date, frequency, nights_count,
  rounds_per_session, round_minutes, games_counted, scoring, auto_confirm_minutes,
  round1_method, seating_method, avoid_repeats)
select e.organization_id, e.id, 1, 'Season 1',
  coalesce((select min(s.date) from sessions s where s.event_id = e.id), current_date),
  'weekly',
  greatest(1, (select count(*) from sessions s where s.event_id = e.id))::int,
  e.rounds_per_session, e.round_minutes, e.games_counted, e.scoring, e.auto_confirm_minutes,
  e.round1_method, e.seating_method, e.avoid_repeats
from events e
where not exists (select 1 from seasons x where x.event_id = e.id);

update sessions s set season_id = x.id
from seasons x where x.event_id = s.event_id and x.number = 1 and s.season_id is null;

insert into season_registrations (organization_id, season_id, member_id)
select r.organization_id, x.id, r.member_id
from event_registrations r join seasons x on x.event_id = r.event_id and x.number = 1
on conflict (season_id, member_id) do nothing;

alter table sessions alter column season_id set not null;
-- Night numbers now count from 1 in each season.
alter table sessions drop constraint if exists sessions_event_id_number_key;
alter table sessions add constraint sessions_season_number_key unique (season_id, number);
create index sessions_season on sessions (season_id);

-- The old per-league setting columns on events (rounds_per_session, scoring, ...) and
-- event_registrations are no longer read by the app. They are kept so this change can be
-- rolled back safely; a later migration can drop them.

alter table seasons enable row level security;
alter table season_registrations enable row level security;
create policy seasons_admin_all on seasons for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy season_regs_admin_all on season_registrations for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));

grant all on all tables in schema public to service_role;
