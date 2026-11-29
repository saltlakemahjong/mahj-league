-- Piece D: Platform Owner console.
-- The Platform Owner sits above every club. It is NOT a club role (member_roles), so no
-- club's own settings can ever grant it. Add one with: node scripts/add-platform-owner.ts <email>

create table platform_owners (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Every Platform Owner action: view-as, plan changes, branding resets, login resets, new clubs.
create table platform_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_auth_user_id uuid references auth.users(id) on delete set null,
  actor_email text,
  organization_id uuid references organizations(id) on delete set null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index platform_audit_org on platform_audit_log (organization_id, created_at desc);

-- Only the server (secret key) reads or writes these. No policies = the public key gets nothing.
alter table platform_owners enable row level security;
alter table platform_audit_log enable row level security;
grant all on platform_owners, platform_audit_log to service_role;
