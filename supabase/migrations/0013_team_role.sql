-- Batch D2, part 1 of 2: the Team member role.
-- A new role value has to be saved on its own before any rule can use it,
-- so this file only adds it. Run 0014_team_permissions.sql next.
-- Safe to run more than once.

alter type member_role add value if not exists 'team';
