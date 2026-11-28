-- Piece 1: tenancy, theme, people, sign-in, roster imports.
-- The app reads/writes these from the server with the secret key (lib/db.ts),
-- filtering by organization_id on every query. RLS below protects the tables
-- from the public (publishable) key.

create extension if not exists pgcrypto;

create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  timezone text not null default 'America/Denver',
  season_ends_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table org_themes (
  organization_id uuid primary key references organizations(id) on delete cascade,
  "primary" text not null, secondary text not null, accent text not null,
  background text not null, text text not null, alert text not null,
  heading_font text not null, body_font text not null,
  logo_url text, favicon_url text,
  header_style text not null default 'plain' check (header_style in ('plain','striped')),
  updated_at timestamptz not null default now()
);

create table members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  first_name text not null,
  last_name text not null default '',
  email text,
  phone text,
  auth_user_id uuid unique references auth.users(id) on delete set null, -- Admins/Owners only
  pin_hash text,
  pin_set_at timestamptz,
  pin_failed_attempts int not null default 0,
  pin_locked_until timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index members_org_email on members (organization_id, lower(email)) where email is not null;
create index members_org on members (organization_id);

create type member_role as enum ('owner','admin','player','sub');
create table member_roles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  role member_role not null,
  unique (member_id, role)
);

create table device_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  token_hash text not null unique, -- sha256 of the cookie token
  device_label text,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table sign_in_qr_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table roster_imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  file_name text not null,
  status text not null check (status in ('preview','applied','cancelled')),
  rows_total int not null, rows_added int not null, rows_matched int not null, rows_skipped int not null,
  plan jsonb not null,
  created_by uuid references members(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
-- Admins (Supabase Auth users) see only their own organization.
-- Player PIN checks and device sessions run server-side with the service
-- role key, so players never query these tables directly.

create or replace function is_org_admin(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members m join member_roles r on r.member_id = m.id
    where m.auth_user_id = auth.uid() and m.organization_id = org
      and m.is_active and r.role in ('admin','owner')
  );
$$;

alter table organizations enable row level security;
alter table org_themes enable row level security;
alter table members enable row level security;
alter table member_roles enable row level security;
alter table device_sessions enable row level security;
alter table sign_in_qr_codes enable row level security;
alter table roster_imports enable row level security;

create policy org_admin_read on organizations for select using (is_org_admin(id));
create policy theme_admin_all on org_themes for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy members_admin_all on members for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy roles_admin_all on member_roles for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy devices_admin_read on device_sessions for select using (is_org_admin(organization_id));
create policy qr_admin_all on sign_in_qr_codes for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));
create policy imports_admin_all on roster_imports for all using (is_org_admin(organization_id)) with check (is_org_admin(organization_id));

-- The server uses the secret key (service_role). Make sure it can reach the tables
-- even if this project doesn't auto-grant new tables to the Data API.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant usage on type member_role to service_role;
