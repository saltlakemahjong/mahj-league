-- Batch D2, part 2 of 2: what a Team member may do (run 0013_team_role.sql first).
--
-- The app reads and writes with the secret key (it skips these rules) and checks every
-- action on the server (lib/permissions.ts). These rules are the second lock: they decide
-- what a signed-in Admin or Team member could do if they went to the database directly.
--
-- Team member CAN: check-in, tables and seats, rounds and timer, games and score corrections,
--   sub requests, add and edit players (no logins), read the club and its leagues.
-- Team member CANNOT: change club settings, branding or plan, create or edit leagues and
--   seasons, delete players, import CSV, add or remove Admins or Team members.
-- Only the Owner can add or remove Admins. Admins can add or remove Team members.
--
-- Existing "is club Admin" rules are kept, so Owners and Admins can do exactly what they did.
-- Safe to run more than once.

begin;

-- ---------- Checks ----------
-- Owner, Admin or Team member of this club.
create or replace function is_org_staff(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members m join member_roles r on r.member_id = m.id
    where m.auth_user_id = auth.uid() and m.organization_id = org
      and m.is_active and r.role in ('owner','admin','team')
  );
$$;

-- The club's Owner.
create or replace function is_org_owner(org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from members m join member_roles r on r.member_id = m.id
    where m.auth_user_id = auth.uid() and m.organization_id = org
      and m.is_active and r.role = 'owner'
  );
$$;

-- The signed-in person's own roster record in this club (for the audit log).
create or replace function my_member_id(org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.id from members m where m.auth_user_id = auth.uid() and m.organization_id = org and m.is_active limit 1;
$$;

-- ---------- Read only for Team members ----------
drop policy if exists org_staff_read on organizations;
create policy org_staff_read on organizations for select using (is_org_staff(id));
drop policy if exists theme_staff_read on org_themes;
create policy theme_staff_read on org_themes for select using (is_org_staff(organization_id));
drop policy if exists events_staff_read on events;
create policy events_staff_read on events for select using (is_org_staff(organization_id));
drop policy if exists regs_staff_read on event_registrations;
create policy regs_staff_read on event_registrations for select using (is_org_staff(organization_id));
drop policy if exists seasons_staff_read on seasons;
create policy seasons_staff_read on seasons for select using (is_org_staff(organization_id));
drop policy if exists season_regs_staff_read on season_registrations;
create policy season_regs_staff_read on season_registrations for select using (is_org_staff(organization_id));
-- A walk-in checked in as a Player joins the season.
drop policy if exists season_regs_staff_insert on season_registrations;
create policy season_regs_staff_insert on season_registrations for insert with check (is_org_staff(organization_id));

-- ---------- Sessions: read and change (open check-in, run it). Not add or delete. ----------
drop policy if exists sessions_staff_read on sessions;
create policy sessions_staff_read on sessions for select using (is_org_staff(organization_id));
drop policy if exists sessions_staff_update on sessions;
create policy sessions_staff_update on sessions for update
  using (is_org_staff(organization_id)) with check (is_org_staff(organization_id));

-- ---------- Session-day tables: read and write ----------
do $$
declare t text;
begin
  foreach t in array array['attendance','rounds','round_tables','seats','games','game_seats',
                           'game_confirmations','sub_availability','sub_requests','sub_assignments']
  loop
    execute format('drop policy if exists %I on %I', t || '_staff_all', t);
    execute format('create policy %I on %I for all using (is_org_staff(organization_id)) with check (is_org_staff(organization_id))',
                   t || '_staff_all', t);
  end loop;
end $$;

-- ---------- Players: read, add (walk-ins), edit. Never delete, never touch a login. ----------
drop policy if exists members_staff_read on members;
create policy members_staff_read on members for select using (is_org_staff(organization_id));
drop policy if exists members_staff_insert on members;
create policy members_staff_insert on members for insert
  with check (is_org_staff(organization_id) and auth_user_id is null);
drop policy if exists members_staff_update on members;
create policy members_staff_update on members for update
  using (is_org_staff(organization_id) and auth_user_id is null)
  with check (is_org_staff(organization_id) and auth_user_id is null);

-- ---------- Roles ----------
-- Before: any Admin could add or remove any role. Now:
--   Owner: any role (only the Owner adds or removes Admins).
--   Admin: Player, Sub and Team member roles.
--   Team member: Player and Sub roles only (walk-ins, editing a player).
drop policy if exists roles_admin_all on member_roles;
drop policy if exists roles_staff_read on member_roles;
create policy roles_staff_read on member_roles for select using (is_org_staff(organization_id));
drop policy if exists roles_owner_all on member_roles;
create policy roles_owner_all on member_roles for all
  using (is_org_owner(organization_id)) with check (is_org_owner(organization_id));
drop policy if exists roles_admin_people on member_roles;
create policy roles_admin_people on member_roles for all
  using (is_org_admin(organization_id) and role in ('player','sub','team'))
  with check (is_org_admin(organization_id) and role in ('player','sub','team'));
drop policy if exists roles_team_players on member_roles;
create policy roles_team_players on member_roles for all
  using (is_org_staff(organization_id) and role in ('player','sub'))
  with check (is_org_staff(organization_id) and role in ('player','sub'));

-- ---------- Audit log: read, and add entries in their own name. Never edit or delete. ----------
drop policy if exists audit_staff_read on audit_log;
create policy audit_staff_read on audit_log for select using (is_org_staff(organization_id));
drop policy if exists audit_team_insert on audit_log;
create policy audit_team_insert on audit_log for insert
  with check (is_org_staff(organization_id) and actor_role = 'team' and actor_member_id = my_member_id(organization_id));

-- Team members' changes are recorded as 'team', and need a reason just like an Admin's.
alter table audit_log drop constraint if exists audit_log_actor_role_check;
alter table audit_log add constraint audit_log_actor_role_check
  check (actor_role in ('admin','team','player','system'));
alter table audit_log drop constraint if exists audit_log_check;
alter table audit_log drop constraint if exists audit_log_reason_required;
alter table audit_log add constraint audit_log_reason_required
  check (actor_role not in ('admin','team') or length(trim(coalesce(reason, ''))) > 0);

grant execute on function is_org_staff(uuid), is_org_owner(uuid), my_member_id(uuid) to authenticated, service_role;

commit;
