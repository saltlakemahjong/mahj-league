# Handoff: Mahj League tournament app (prototype complete, live tested)

## Context
I'm Katie, founder of Salt Lake Mahjong Club (SLMC). I built and live tested a working prototype of a multi-tenant American Mahjong tournament and league app with Claude. Next step: plan and start the real build. Walk me through it step by step.

- Prototype: https://claude.ai/artifact/QhWWPhbcumu5ywK9xLNyam (a private, single-page Claude artifact using shared live storage, so multiple signed-in devices see the same data)
- Source spec: "Mahjong Tournament App: Product Spec v1" (Nov 24, 2026)
- Design reference: my 14-screen design set (Fraunces + Montserrat, cream #F7F5EE, sage #4E6148, slate #5E6C8F, navy #1C2333, red #8A2E2E, striped header with scallop edge)

## What the prototype proves (all working and tested)
**Roles:** Player (phone), Admin (desktop console), Display (TV). A switcher plus a "Playing as" menu stand in for real logins.

**Event setup:** League season (many dated sessions) or one-day tournament. Session dates come from first session date plus "meets every X days," picked from Month/Day/Year dropdowns. Logo upload shows on phones, the Admin screen and the TV. Scoring values are editable.

**Scoring (NMJL default preset):**
- Winner gets the card value, plus 10 for self-picked and 10 for jokerless (Singles & Pairs hands don't qualify)
- Whoever threw the winning tile loses 10 if the winner had 0 to 1 exposures, or 20 if 2 or more. No penalty on a self-pick.
- Wall game: +10 each
- Guided entry: East answers taps, sees a live preview, then a "Look right?" review step before submitting

**Rounds:** 2 rounds per session, 4 games or 60 minutes, best 3 count. A server-side timer with pause and +5 min. "Call time" voids any game in progress (0 for that table) and locks entry. Calling time on the final round saves the session and opens the next one, with an undo.

**Confirmations and disputes:**
- Tablemates confirm each game. Auto-confirm after 5 minutes (setting).
- A flag goes back to East first. East fixes it (the table confirms again) or sends it to the Admin.
- The Admin corrects any game, including in past rounds or sessions, with a required reason. The Admin can also move a game to the right table or change who played a seat. Every change goes in the audit log.

**Seating:**
- Round 1: random, or seeded by rating
- Later rounds, default fixed rotation (SLMC rule): East moves up one table, West moves down one table, North slides to East, South stays. The incoming East player takes the North seat. The last table wraps to Table 1.
- Alternate: ranked seating (ranks 1 to 4 at Table 1, and so on), with an optional "avoid repeat opponents" swap pass
- Uneven counts: fill with subs first. Otherwise the fewest 3-player tables, at the bottom of the room. Rotation carries 3-player tables. 5 players is the only count that can't be seated.
- The Admin can tap to swap, tap a sub into any seat (even mid-round), remove a player from a table (blocked below 3), or add a late arrival to a 3-player table
- Warnings when seated players are absent, and when standings or attendance change after tables are built (one-tap Regenerate)

**Standings:**
- Session view and season view (the sum of sessions), updating live as games confirm
- Tie-breakers: most mahjongs in counted games, then fewest throw-ins, then a shared rank shown as "T-2" and listed alphabetically
- Movement arrows on the TV. The TV alternates tonight's top 10 with the season top 10.

**Check-in:** a phone "I'm here" button, "Running late," the Admin's manual check-in / no-show / mark out / undo, walk-ins, CSV import, and a QR code on the TV and Roster.

**Roster:** add, edit or delete players. Tap a player's table to see everyone seated there.

**Subs:**
- An org-level sub pool with per-date availability set by each sub
- Player requests a sub for the rest of a session or a future session, optionally picking one. The Admin approves, declines or assigns someone else.
- Marking a seated player out prompts for a sub. Sub scores credit the registered player, and each game records who actually played.

**Messages:** every sub assignment drafts a text and email (shown with a Copy button).

**Export:** CSV with season rank, season totals, each session's points, and this session's round scores.

## Stress tests run and passed
1. 37 players: 7 tables of 4 and 3 of 3; every player seated exactly once across rotation and ranked
2. 2 no-shows after tables posted: Start Round warns and blocks; subs or Regenerate fix it
3. A player leaves mid-round: the sub finishes and scores credit the original player, with the correct names on past games
4. Ties on points and mahjongs: resolved by throw-ins; full ties share a rank
5. Correcting a past-round score after next-round tables were built: standings update and a Regenerate prompt appears
6. Score entered for the wrong table: the Admin moves it and the scores move to the right players

## Known limits (why this needs a real build)
- Hosted inside Claude: anyone opening the link or QR must sign in to Claude and be invited as an Editor. Real players can't use it.
- No per-player login or personal links. "Playing as" is a testing stand-in.
- Can't send texts or emails; the Messages tab only drafts them.
- Single tenant (one club), no billing, no offline score entry

## What the real app needs (from spec plus testing)
- Magic-link login (email or SMS), with each player's personal link remembering them on their phone
- A public QR check-in URL on the app's own domain
- Multi-tenant orgs with row-level security (organization_id on every record), and roles: Owner, Admin, Player, Sub
- Real SMS and email sending (sub assignments, approvals, round postings)
- A server-authoritative round timer and realtime sync across phones, the Admin console and the TV
- Offline-tolerant score entry for spotty venue Wi-Fi (spec Phase 2)
- Data model in spec section 8, plus what testing added:
  - Session date and number
  - Per-session subs (subFor[session][player] = {sub, fromRound})
  - Game seats store both the credited player and the actual player
  - Game status: submitted / review (East) / disputed (Admin) / confirmed / voided
  - Audit log
  - Sub availability by session

## Decisions already made
- Rotation rule as above, and the default for later rounds
- Flags go to East before the Admin
- "Admin" replaces "TD" in all labels
- Uneven counts: subs first, then 3-player tables (no byes)
- Sub scores count toward the registered player

## Open questions (from spec section 11)
- Jokerless bonus default: +10 or +20? Penalty with 2 or more exposures: -20 or -25? (prototype uses +10 and -20)
- With 4 exposures, the same penalty as 2 to 3? (prototype treats 2+ the same)
- Auto-confirm timer length (prototype: 5 minutes, editable)
- False mahjong / dead hand penalty: needed or custom only?
- Should sub-played games appear in the sub's public history?
- Season standings: all sessions, or best N of M? (prototype: all)
- Tech stack (suggested in spec: Next.js + Supabase) and who builds: me with Claude, or a contractor
- Pricing, plan tiers and free-tier limits (Phase 2)

## What I want from you next
Walk me through the build step by step:
1. Recommend a stack and hosting, and explain the tradeoffs for a non-engineer
2. Turn the prototype into a phased build plan: an MVP to run a real SLMC league night, then Phase 2 and 3 from the spec
3. Tell me what accounts and services I need to set up first (domain, database, auth, SMS and email provider) and the rough monthly cost
4. Then start building the MVP with me, one piece at a time