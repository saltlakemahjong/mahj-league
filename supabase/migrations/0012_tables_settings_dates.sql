-- Batch D1: tables as real records, league settings, editable session dates.
-- Same rules as before: the server reads/writes with the secret key and filters by
-- organization_id; the existing RLS policies on games, seasons and sessions still apply.
-- Safe to run once. It stops (and changes nothing) if any game can't be matched to its table.

begin;

-- ---------- 1. Games link to their table record ----------
-- Before: games pointed at (round_id, table_number). Now they point at the round_tables row.
-- A table with games can't be deleted (seat changes now update tables in place).
alter table games add column if not exists table_id uuid references round_tables(id) on delete restrict;

update games g set table_id = t.id
from round_tables t
where t.round_id = g.round_id and t.table_number = g.table_number and g.table_id is null;

do $$
declare missing int;
begin
  select count(*) into missing from games where table_id is null;
  if missing > 0 then
    raise exception 'Stopped: % game(s) have no matching table. Nothing was changed.', missing;
  end if;
end $$;

alter table games alter column table_id set not null;
create index if not exists games_table on games (table_id);
-- One game number per table (was: per round + table number).
alter table games drop constraint if exists games_round_id_table_number_game_number_key;
alter table games add constraint games_table_game_number_key unique (table_id, game_number);
-- games.table_number is no longer read by the app. It is kept up to date so this change can be
-- rolled back; a later migration can drop it.

-- ---------- 2. League settings (per season) ----------
-- Existing seasons get the values that match how they already work:
-- whichever first (games or time), 3-player tables off, total points.
alter table seasons
  add column if not exists round_end_mode text not null default 'either'
    check (round_end_mode in ('games','time','either')),
  add column if not exists allow_three_player boolean not null default false,
  add column if not exists standings_mode text not null default 'total'
    check (standings_mode in ('total','drop_lowest')),
  -- Dates the Admin skipped. Planned sessions never land on these.
  add column if not exists skipped_dates date[] not null default '{}';

-- ---------- 3. Per-session settings ----------
alter table sessions
  -- Rounds for this session only. null = use the season's number.
  add column if not exists rounds_per_session int check (rounds_per_session between 1 and 6),
  -- The Admin changed this date by hand: changing the season's start date or rhythm won't move it.
  add column if not exists date_locked boolean not null default false,
  -- The Admin chose "Use a 3-player table this session" (only matters when 3-player tables are off).
  add column if not exists three_player_ok boolean not null default false;

commit;
