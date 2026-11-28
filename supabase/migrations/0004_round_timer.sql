-- Piece 4: round timer and standings settings.
-- Standings are worked out from games in code (lib/standings.ts), never stored.

-- League settings: round length and how many games count per round (best 3 of 4).
alter table events
  add column round_minutes int not null default 60 check (round_minutes between 5 and 240),
  add column games_counted int not null default 3 check (games_counted between 1 and 10);

-- Server-authoritative timer. Screens work out time left from these timestamps.
alter table rounds
  add column started_at timestamptz,
  add column paused_at timestamptz,
  add column paused_seconds int not null default 0,
  add column extra_minutes int not null default 0,
  add column time_called_at timestamptz,
  -- When calling time on the last round opened the next session (so Undo can remove it).
  add column opened_session_id uuid references sessions(id) on delete set null;
