# Database design (full product)

Target design for the finished, sellable product. We build it one piece at a time;
each piece becomes a Supabase migration. Nothing here is created yet.

Migrations so far (in `supabase/migrations/`, run in this order): `0001_people_and_sign_in.sql`, `0002_leagues_checkin_seating.sql`, `0003_scores_confirmations_audit.sql`, `0004_round_timer.sql`, `0005_seasons.sql`, `0006_club_settings.sql`, `0007_plans.sql`, `0008_platform_owner.sql`, `0009_subs.sql`, `0010_tv_link.sql`, `0011_night_time_location.sql`, `0012_tables_settings_dates.sql`, `0013_team_role.sql`, `0014_team_permissions.sql`, `0015_player_levels.sql`, `0016_security_hardening.sql`, `0017_security_advisor.sql`.
To see which are applied to a database, open Platform console → Database updates (`/platform/migrations`).

Rules that apply to every table:
- `id uuid` primary key, `created_at`, `updated_at`.
- `organization_id` on every club-owned row, enforced by Row Level Security.
- No club branding or wording in code: it lives in `org_themes` and `org_labels`.
- Standings are **views**, never stored, so rule changes recalculate cleanly.

## 1. Platform & tenancy

| Table | Purpose | Key columns |
|---|---|---|
| `organizations` | One club (tenant) | name, slug, status, plan_id, timezone |
| `org_domains` | Subdomain / custom domain per club | hostname, is_primary, verified_at |
| `org_themes` | White-label branding | primary, secondary, accent, background, text, alert colors; heading_font, body_font; logo_url, favicon_url, header_style |
| `org_labels` | On-screen wording overrides | key, value (e.g. `role.admin` → "Admin") |
| `plans` | Product tiers (Phase 2) | name, player_cap, events_per_month, price_cents |
| `subscriptions` | Billing per club (Phase 2) | plan_id, billing_customer_id, status, renews_at |
| `org_settings` | Club defaults | auto_confirm_minutes, default_preset_id, card_year |

## 2. People & sign-in

| Table | Purpose | Key columns |
|---|---|---|
| `members` | A person inside one club | first_name, last_name, email, phone, skill_level, auth_user_id (Owners, Admins, Team members only), pin_hash, pin_set_at, is_active |
| `member_roles` | Owner, Admin, Team member (`team`, built: 0013), Player, Sub (a person can hold several) | member_id, role |
| `device_sessions` | Phone stays signed in all season | member_id, token_hash, device_label, expires_at, revoked_at |
| `sign_in_qr_codes` | Admin-printed personal QR | member_id, token_hash, expires_at, used_at |
| `roster_imports` | CSV roster import history | file_name, rows_total, rows_added, rows_matched, mapping (json) |

Admins and Team members sign in with Supabase Auth (email + password). Players/subs use name + 4-digit PIN → `device_sessions`.

**Who can do what (built: 0014, `lib/permissions.ts`).** One permission list drives the menu, every page
(`requirePage`) and every server action (`requireCan`). The database rules follow it as a second lock:
- Owner: everything. Only the Owner adds or removes Admins (`is_org_owner`).
- Admin: everything except adding or removing Admins (`is_org_admin`, unchanged).
- Team member (`is_org_staff` = Owner, Admin or Team member): reads the club, leagues, seasons and roster;
  writes session-day tables (attendance, rounds, round_tables, seats, games, game_seats, game_confirmations,
  sub_availability, sub_requests, sub_assignments); updates sessions; adds walk-ins to a season; adds and
  edits players with no login (never deletes); adds or removes only Player/Sub roles; adds audit entries in
  their own name as `team` (reason required). Cannot touch club settings, branding, plan, leagues, seasons,
  CSV imports or logins.

## 3. Rules

| Table | Purpose | Key columns |
|---|---|---|
| `scoring_presets` | NMJL default + club presets | self_pick_bonus, jokerless_bonus, discard_penalty_low, discard_penalty_high, high_exposure_threshold, wall_game_bonus, is_default |
| `custom_penalties` | False mahjong / dead hand etc. (Phase 2) | preset_id, name, points, applies_to |
| `card_hands` | NMJL card lines by year (shared, org_id null) | card_year, section, line_label, value, is_singles_pairs |

## 4. Events (leagues and tournaments)

| Table | Purpose | Key columns |
|---|---|---|
| `events` | League season or one-day tournament | type (`league`,`tournament`), name, venue, starts_on, ends_on, status, preset_id, rules_snapshot (json), seating_method, round1_method, rounds_per_session, round_minutes, max_games, games_counted, season_counting (`all` / `best_n`), best_n |
| `seasons` | One season of a league (built: 0005). Holds every setting that can change season to season | event_id, number, name, start_date, frequency (`weekly`,`every_2_weeks`,`monthly`), nights_count, rounds_per_session, round_minutes, games_counted, scoring (json), auto_confirm_minutes, round1_method, seating_method, avoid_repeats, copied_from_season_id |
| `season_registrations` | Player entered in a season (built: 0005; replaces `event_registrations` for leagues) | season_id, member_id |
| `event_registrations` | Player entered in a tournament | event_id, member_id, seed, status |
| `sessions` | One session (league) or day (tournament). Sessions are created from the season's dates | event_id, season_id, number (per season), date, status (`scheduled`,`check_in`,`live`,`closed`) |
| `display_screens` | TV link (no login) | event_id, token_hash, last_seen_at |

## 5. Event day

| Table | Purpose | Key columns |
|---|---|---|
| `attendance` | Check-in per session | session_id, registration_id, status (`expected`,`here`,`late`,`no_show`,`out`), checked_in_at, checked_in_by |
| `sub_availability` | Sub says "I can play" per session | session_id, member_id, available |
| `sub_requests` | Player asks for a sub | session_id, registration_id, from_round, requested_sub_id, reason, status, assigned_sub_id, decided_by, decided_at |
| `sub_assignments` | Who is actually subbing (subFor) | session_id, registration_id, sub_member_id, from_round, message_draft |
| `rounds` | Timed round | session_id, number, status, started_at, paused_at, paused_seconds, extra_minutes, time_called_at, seating_method, published_at |
| `tables` | Tables in a round | round_id, table_number, size (3/4), status |
| `seats` | Who sits where | table_id, wind, credited_registration_id, played_by_member_id |
| `games` | One hand | table_id, game_number, status (`submitted`,`review`,`disputed`,`confirmed`,`voided`), outcome (`mahjong`,`wall`), winner_seat_id, discarder_seat_id, card_hand_id, hand_value, self_pick, jokerless, exposures, submitted_by, submitted_at, confirmed_at |
| `game_scores` | Points per seat | game_id, seat_id, points, is_mahjong, is_throw_in |
| `game_confirmations` | Confirm / flag | game_id, seat_id, action (`confirm`,`flag`), note |

## 6. Trust & history

| Table | Purpose | Key columns |
|---|---|---|
| `audit_log` | Every Admin change, reason required | actor_member_id, entity, entity_id, action, before (json), after (json), reason |

## 7. Views (computed)

- `v_round_scores` — best-N games per player per round
- `v_session_standings` — sum of rounds + tie-breakers (mahjongs, throw-ins)
- `v_season_standings` — sum of sessions (or best N)
- `v_player_history` — games actually played, by person

## Build order (suggested)

1. Tenancy + theme + members/roles + Admin login
2. Events, sessions, roster import, check-in
3. Rounds, timer, seating
4. Games, scoring, confirmations, audit log
5. Standings views + TV display
6. Subs
7. Phase 2: plans, subscriptions, custom penalties, card picker, domains
