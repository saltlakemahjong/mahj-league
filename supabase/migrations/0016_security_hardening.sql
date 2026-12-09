-- 0016 Security hardening (audit of December 2026).
--
-- The app never lets a browser or phone query the database directly: every read and
-- write runs on the server with the secret key (lib/supabase.ts serviceDb), and
-- Supabase Auth is used only to sign Admins in. So the public "anon" key, and any
-- logged-in Supabase account, need NO access to the tables at all.
--
-- This update makes that explicit and permanent, whatever the project's Data API
-- defaults were when it was created:
--   1. Take every table, sequence and function privilege away from anon and authenticated.
--   2. Stop new tables and functions from getting those privileges automatically.
--   3. A second lock on the tables that grant access (logins, roles, plans, PINs):
--      a trigger refuses any change that doesn't come from the server.
--   4. Keep a copy of every deleted row on key tables (deleted_rows), so a mistake
--      or a bad actor can be undone by hand.
--   5. Fix the one function without a fixed search_path (Security Advisor warning).
--
-- Row Level Security stays on for every table as a further safety net.
-- Safe to run more than once.

-- ---------- 1. No direct access for the public key or logged-in accounts ----------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;

-- The server (secret key) keeps full access.
grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- The Row Level Security checks only ever answer about the signed-in person.
-- Kept for logged-in accounts so the policies keep working if a table is ever opened up.
grant execute on function is_org_admin(uuid), is_org_staff(uuid), is_org_owner(uuid), my_member_id(uuid) to authenticated;

-- ---------- 2. New tables and functions start closed ----------
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
-- Postgres lets everyone run new functions unless this global default is turned off too.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- ---------- 3. Only the server may change who has access ----------
-- Logins, roles, PINs and phone sign-ins (members, member_roles, device_sessions,
-- sign_in_qr_codes), plans and club status (organizations), Platform Owners, and
-- both audit logs. A change from the public key or a logged-in account is refused.
create or replace function reject_client_writes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'Only the server can change %.', tg_table_name using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['members','member_roles','device_sessions','sign_in_qr_codes',
                           'organizations','platform_owners','platform_audit_log','audit_log']
  loop
    execute format('drop trigger if exists %I on %I', t || '_server_only', t);
    execute format('create trigger %I before insert or update or delete on %I
                    for each row execute function reject_client_writes()', t || '_server_only', t);
    execute format('drop trigger if exists %I on %I', t || '_server_only_truncate', t);
    execute format('create trigger %I before truncate on %I
                    for each statement execute function reject_client_writes()', t || '_server_only_truncate', t);
  end loop;
end $$;

-- ---------- 4. A copy of every deleted row on key tables ----------
-- Not linked to the club by a foreign key, so copies survive even if the club is deleted.
-- PIN hashes are left out. The server can read it but not change it; only the database
-- owner (the Supabase SQL Editor) can clear old copies.
create table if not exists deleted_rows (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid,
  organization_id uuid,
  row_data jsonb not null,
  deleted_by text not null,
  deleted_at timestamptz not null default now()
);
create index if not exists deleted_rows_org on deleted_rows (organization_id, deleted_at);
alter table deleted_rows enable row level security;
revoke all on deleted_rows from anon, authenticated;
grant select on deleted_rows to service_role;
revoke insert, update, delete, truncate on deleted_rows from service_role;

create or replace function archive_deleted_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := to_jsonb(old) - 'pin_hash';
  claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  insert into public.deleted_rows (table_name, row_id, organization_id, row_data, deleted_by)
  values (
    tg_table_name,
    (r->>'id')::uuid,
    coalesce(r->>'organization_id', case when tg_table_name = 'organizations' then r->>'id' end)::uuid,
    r,
    coalesce(claims->>'role', session_user::text)
  );
  return old;
end $$;
revoke all on function archive_deleted_row() from anon, authenticated, public;

do $$
declare t text;
begin
  foreach t in array array['organizations','members','member_roles','player_levels','events',
                           'seasons','sessions','games','game_seats']
  loop
    execute format('drop trigger if exists %I on %I', t || '_keep_deleted', t);
    execute format('create trigger %I after delete on %I
                    for each row execute function archive_deleted_row()', t || '_keep_deleted', t);
  end loop;
end $$;

-- ---------- 5. Fixed search_path for the audit-log guard ----------
alter function audit_log_append_only() set search_path = '';
