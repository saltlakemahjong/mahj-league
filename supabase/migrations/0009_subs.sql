-- Piece: Subs. Sub pool availability, sub requests, Admin approval, sub assignments.
-- The sub pool itself is club-wide: members with the 'sub' role (0001).
-- Same pattern as 0002: the server reads/writes with the secret key and
-- filters by organization_id; RLS keeps the public key out.

-- A sub says "I can play" / "I can't" for one night.
create table sub_availability (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  available boolean not null,
  updated_at timestamptz not null default now(),
  unique (session_id, member_id)
);
create index sub_availability_org on sub_availability (organization_id, session_id);

-- A player asks for a sub for a night (whole night, or the rest of it from a round).
create table sub_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,          -- the registered player
  from_round int not null default 1 check (from_round between 1 and 6),
  requested_sub_id uuid references members(id) on delete set null,           -- the player's pick (optional)
  note text,
  status text not null default 'pending' check (status in ('pending','approved','declined','cancelled')),
  assigned_sub_id uuid references members(id) on delete set null,            -- who the Admin approved
  decided_by uuid references members(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index sub_requests_org on sub_requests (organization_id, status, created_at desc);

-- Who is actually subbing (subFor[session][player] = { sub, fromRound }).
-- Scores still credit the registered player; seats record who actually played.
create table sub_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,          -- the registered player
  sub_member_id uuid not null references members(id) on delete cascade,
  from_round int not null default 1 check (from_round between 1 and 6),
  request_id uuid references sub_requests(id) on delete set null,
  created_by uuid references members(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (session_id, member_id),
  unique (session_id, sub_member_id)
);
create index sub_assignments_org on sub_assignments (organization_id, session_id);

alter table sub_availability enable row level security;
alter table sub_requests enable row level security;
alter table sub_assignments enable row level security;
create policy sub_avail_admin_all on sub_availability for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy sub_req_admin_all on sub_requests for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy sub_assign_admin_all on sub_assignments for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));

grant all on sub_availability, sub_requests, sub_assignments to service_role;
