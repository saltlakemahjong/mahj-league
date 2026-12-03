-- Piece: Night start time and location.
-- The season holds the usual start time and location (set on season setup).
-- Each night can override either one (edited per night on the season page).
-- A night with neither set shows its date only.
-- Same rules as before: the server reads/writes with the secret key and filters
-- by organization_id; existing RLS policies on seasons and sessions still apply.

alter table seasons add column if not exists start_time time;
alter table seasons add column if not exists location text check (char_length(location) <= 120);

alter table sessions add column if not exists start_time time;   -- null = use the season's
alter table sessions add column if not exists location text check (char_length(location) <= 120); -- null = use the season's
