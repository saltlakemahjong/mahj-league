-- Piece 3: score entry, tablemate confirmation, flags, Admin corrections, audit log.
-- Same pattern as 0001/0002: the server reads/writes with the secret key and
-- filters by organization_id; RLS keeps the public key out.

-- Scoring rules per league (NMJL default preset; every value editable).
alter table events
  add column scoring jsonb not null default
    '{"self_pick_bonus":10,"jokerless_bonus":10,"throw_penalty_low":10,"throw_penalty_high":20,"wall_game_points":10,"max_games":4}',
  add column auto_confirm_minutes int not null default 5 check (auto_confirm_minutes between 1 and 60);

-- One game (hand) at one table in one round.
-- Games point at the round + table NUMBER (not a round_tables row), so seat changes
-- don't touch games, and "move to the right table" is just a new table number.
create table games (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  round_id uuid not null references rounds(id) on delete restrict, -- never lose scores to a Regenerate
  table_number int not null,
  game_number int not null,
  status text not null default 'submitted' check (status in ('submitted','review','disputed','confirmed','voided')),
  answers jsonb not null,          -- what East tapped (see lib/games.ts GameAnswers)
  submitted_by uuid references members(id) on delete set null,
  submitted_at timestamptz not null default now(),
  auto_confirm_at timestamptz,     -- confirms itself after this unless flagged
  confirmed_at timestamptz,
  flagged_by uuid references members(id) on delete set null,
  flag_note text,
  updated_at timestamptz not null default now(),
  unique (round_id, table_number, game_number)
);
create index games_org_round on games (organization_id, round_id);

-- Points per seat. credited = whose score it counts for; played_by = who actually sat there.
create table game_seats (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  game_id uuid not null references games(id) on delete cascade,
  wind text not null check (wind in ('E','S','W','N')),
  credited_member_id uuid not null references members(id) on delete restrict,
  played_by_member_id uuid not null references members(id) on delete restrict,
  points int not null,
  unique (game_id, wind)
);

-- Tablemates confirm or flag. One answer per person per game (cleared when East fixes it).
create table game_confirmations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  game_id uuid not null references games(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  action text not null check (action in ('confirm','flag')),
  note text,
  created_at timestamptz not null default now(),
  unique (game_id, member_id)
);

-- Every change to a game, with who and why. Admin changes MUST have a reason.
create table audit_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  actor_member_id uuid references members(id) on delete set null,
  actor_role text not null check (actor_role in ('admin','player','system')),
  entity text not null,
  entity_id uuid not null,
  action text not null,
  reason text,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now(),
  check (actor_role <> 'admin' or length(trim(coalesce(reason, ''))) > 0)
);
create index audit_org_entity on audit_log (organization_id, entity, entity_id, created_at);

-- The audit log is append-only: no edits, no deletes, even with the secret key.
create or replace function audit_log_append_only() returns trigger language plpgsql as $$
begin
  raise exception 'The audit log cannot be changed or deleted.';
end $$;
create trigger audit_log_no_update before update or delete on audit_log
  for each row execute function audit_log_append_only();

alter table games enable row level security;
alter table game_seats enable row level security;
alter table game_confirmations enable row level security;
alter table audit_log enable row level security;

create policy games_admin_all on games for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy game_seats_admin_all on game_seats for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy confirmations_admin_all on game_confirmations for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy audit_admin_read on audit_log for select using (is_org_admin(organization_id));
create policy audit_admin_insert on audit_log for insert with check (is_org_admin(organization_id));

grant all on all tables in schema public to service_role;
