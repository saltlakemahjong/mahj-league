-- Piece 2: leagues, sessions, check-in, rounds and seating.
-- Same pattern as 0001: the server reads/writes with the secret key and
-- filters by organization_id; RLS keeps the public key out.

create table events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name text not null,
  type text not null default 'league' check (type in ('league','tournament')),
  round1_method text not null default 'random' check (round1_method in ('random','seeded')),
  seating_method text not null default 'rotation' check (seating_method in ('rotation','ranked')),
  avoid_repeats boolean not null default true,
  rounds_per_session int not null default 2 check (rounds_per_session between 1 and 6),
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_org on events (organization_id);

create table event_registrations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (event_id, member_id)
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  event_id uuid not null references events(id) on delete cascade,
  number int not null,
  date date not null,
  status text not null default 'check_in' check (status in ('check_in','live','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, number)
);

-- One row per person per session. No row = expected but not here yet.
create table attendance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  status text not null check (status in ('here','late','no_show','out')),
  previous_status text, -- for Admin "Undo"
  is_walk_in boolean not null default false,
  checked_in_at timestamptz,
  updated_via text not null check (updated_via in ('phone','admin')),
  updated_by uuid references members(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (session_id, member_id)
);

create table rounds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  number int not null,
  seating_method text not null check (seating_method in ('random','seeded','rotation','ranked')),
  status text not null default 'draft' check (status in ('draft','published')),
  notes jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, number)
);

create table round_tables (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  round_id uuid not null references rounds(id) on delete cascade,
  table_number int not null,
  size int not null check (size in (3,4)),
  unique (round_id, table_number)
);

-- credited = whose score it counts for; played_by = who actually sat there.
create table seats (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  round_id uuid not null references rounds(id) on delete cascade,
  table_id uuid not null references round_tables(id) on delete cascade,
  wind text not null check (wind in ('E','S','W','N')),
  credited_member_id uuid not null references members(id) on delete cascade,
  played_by_member_id uuid not null references members(id) on delete cascade,
  unique (table_id, wind),
  unique (round_id, played_by_member_id)
);

alter table events enable row level security;
alter table event_registrations enable row level security;
alter table sessions enable row level security;
alter table attendance enable row level security;
alter table rounds enable row level security;
alter table round_tables enable row level security;
alter table seats enable row level security;

create policy events_admin_all on events for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy regs_admin_all on event_registrations for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy sessions_admin_all on sessions for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy attendance_admin_all on attendance for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy rounds_admin_all on rounds for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy tables_admin_all on round_tables for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy seats_admin_all on seats for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));

grant all on all tables in schema public to service_role;
