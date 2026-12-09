-- 0017 Security Advisor follow-up.
--
-- 1. The four "who am I in this club?" checks (is_org_admin, is_org_staff,
--    is_org_owner, my_member_id) were left runnable by logged-in accounts in 0016.
--    The app never lets a logged-in account query the database directly, so close
--    them too. If a table were ever opened to logged-in accounts by mistake, its
--    Row Level Security check would then fail closed (error) instead of running.
-- 2. Repeat 0016's function lock-down and search_path fix (safe to run again).
-- 3. Server-only tables get an explicit "nobody" rule for the public key and
--    logged-in accounts, so their intent is written down (and Security Advisor's
--    "RLS enabled, no policy" notes go away).
-- 4. security_check_version(): lets Platform console > Database updates see that
--    this update ran. Only the server can call it.

-- ---------- 1 and 2. Functions: server only ----------
revoke all on all functions in schema public from anon, authenticated, public;
grant execute on all functions in schema public to service_role;
alter function audit_log_append_only() set search_path = '';

-- ---------- 3. Explicit "nobody" rule on server-only tables ----------
do $$
declare t text;
begin
  foreach t in array array['platform_owners','platform_audit_log','deleted_rows']
  loop
    execute format('drop policy if exists %I on %I', t || '_server_only', t);
    execute format('create policy %I on %I for all to anon, authenticated
                    using (false) with check (false)', t || '_server_only', t);
  end loop;
end $$;

-- ---------- 4. Marker for the Database updates page ----------
create or replace function security_check_version() returns int
language sql immutable set search_path = '' as $$ select 17 $$;
revoke all on function security_check_version() from anon, authenticated, public;
grant execute on function security_check_version() to service_role;
