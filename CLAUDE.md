# Mahj League App: Project Brief for Claude Code

## Who I am and how to work with me
- I'm Katie, founder of Salt Lake Mahjong Club (SLMC). I am not a developer.
- Explain any step I must do myself (creating accounts, pasting keys, clicking in a dashboard) one step at a time, in plain language.
- Build one piece at a time. After each piece: run the tests, tell me exactly how to check it in the browser, list anything you were unsure about, then stop.
- Never change working features unless I ask. When fixing a bug, change only what the fix needs.
- Use "Admin" in all labels (never "TD").

## Goal
A multi-tenant American Mahjong league and tournament web app.
- Near term: run 3 SLMC leagues in January 2027 to work out the kinks.
- Long term: package and sell it to other clubs (white-label, subscriptions). Build clean, documented code a buyer could take over.

## Stack
- Next.js (App Router, TypeScript) on Vercel
- Supabase: Postgres, Auth, Realtime, Row Level Security
- GitHub for code. Two environments: staging and production.
- Keep the account count minimal: GitHub, Supabase, Vercel only. No email or SMS provider in the MVP.
- SLMC runs on a subdomain of its existing Squarespace domain (e.g. league.saltlakemahjongclub.com) via a DNS record. The app itself must stay brand-neutral and not depend on Squarespace.

## Logins (no email or SMS sending)
- Admins: laptop, email + password via Supabase Auth.
- Players and subs: phone. Scan the event QR (or open the league link), pick their name, enter a 4-digit PIN (set on first use, Admin can reset). The phone stays signed in for the whole season (decided).
- Admin can also show or print a personal QR per player that signs them in directly.

## Messaging
- No sending in the MVP. Keep the prototype's drafted text with a Copy button for sub assignments.
- Email notifications are a possible Phase 2 item, not required.

## Roster import
- CSV import that maps an Acuity Scheduling client export (first name, last name, email, phone). Duplicates matched on email or phone.

## Non-negotiables
- Multi-tenant from day one: organization_id on every record, enforced with Row Level Security
- Roles: Platform Owner (Katie only), Club Owner, Club Admin, Player, Sub
- Mobile-first for Player screens; desktop Admin console; TV Display screen
- Server-authoritative round timer; realtime sync across phones, Admin and TV
- Every Admin change to a game is written to an audit log with a required reason
- No secrets in code. Keys live in environment variables.

## Structure (decided; the database must follow this exactly)
- Platform (the product, owned by Katie)
  - Club (an organization that bought the app, e.g. SLMC). Many clubs.
    - Leagues: a club can run several at the same time (e.g. Monday Mahj Night, Wednesday League)
      - Seasons: each league has seasons (e.g. Jan to Mar)
        - Nights: weekly sessions in a season
          - Rounds: rounds within a night
    - Tournaments: one-day events, separate from leagues
- Players and the sub pool belong to the Club, so one person can play in several leagues and seasons.
- Standings are per season (and per night). A player's history spans all seasons.

## Plans and access (manual billing for now)
- Season Pass (lower price, [PRICE]): one league, one season. Access while that season is open.
- Unlimited (higher price, [PRICE]): unlimited leagues, seasons and tournaments, ongoing access.
- When a Season Pass season ends: the club is locked (no viewing, no new nights). Data is kept 90 days, then deleted unless they renew or upgrade. Show the club admin a clear notice with dates before and after.
- No Stripe checkout yet. Katie invoices in Stripe and turns plans on, off or extends them in the Platform Owner console. Build so automatic checkout can be added later.

## Club Admin settings (for each club that buys)
- Club name, logo, contact email, colors and fonts shown in the top bar and on every screen
- Add and remove their own admins
- Create and manage their leagues, seasons, tournaments, roster and sub pool
- See their plan, what it includes, and when access ends

## Platform Owner console (Katie only, separate from any club)
- List of all clubs with plan, status, end date, number of leagues and players
- Create a club and its first admin
- Reset a club admin's login or password
- Reset a club's branding to default
- Change, extend, lock or unlock a club's plan
- "View as club" to see exactly what a club admin sees, for support. Every view-as and change is written to the audit log.
- Platform Owner is a separate role above Owner. It can never be granted from a club's own settings.

## White-label and theming (build this into the database and code from day one)
- Never hardcode a club's colors, fonts, logo, name or wording in components. Everything brand-related comes from the organization's settings.
- Each organization stores a theme: primary, secondary, accent, background, text and alert colors; heading font and body font (from a short approved list); logo; favicon; header style.
- Use theme tokens (CSS variables) everywhere so changing one setting re-skins phones, Admin and TV at once.
- Admin has a Branding page with color pickers, font dropdowns, logo upload and a live preview of a phone screen and the TV.
- Check text contrast automatically and warn if a color choice is hard to read.
- Each organization can have its own subdomain or custom domain (e.g. league.saltlakemahjongclub.com).
- The product has its own neutral name and default theme, separate from SLMC. SLMC is just the first organization.
- Keep all on-screen wording in one place so labels can be changed later without hunting through code.

## SLMC theme (first organization's settings, not the product default)
- Fonts: Fraunces (headings), Montserrat (body)
- Colors: cream #F7F5EE, sage #4E6148, slate #5E6C8F, navy #1C2333, red #8A2E2E
- Striped header with scallop edge
- SLMC logo on phones, Admin and TV

## Scoring (NMJL default preset, all values editable per event)
- Winner gets the card value, +10 self-picked, +10 jokerless (Singles & Pairs hands don't qualify for jokerless)
- Thrower of the winning tile: -10 if winner had 0 to 1 exposures, -20 if 2 or more. No penalty on a self-pick.
- Wall game: +10 each player
- Guided entry: East answers taps, sees a live preview, then a "Look right?" review before submitting

## Rounds
- 2 rounds per session, 4 games or 60 minutes, best 3 count
- Timer with pause and +5 min
- "Call time" voids any game in progress (0 for that table) and locks entry
- Calling time on the final round saves the session and opens the next one, with undo

## Confirmations and disputes
- Tablemates confirm each game; auto-confirm after 5 minutes (setting)
- A flag goes to East first. East fixes it (table re-confirms) or sends it to Admin.
- Admin can correct any game (including past rounds and sessions) with a required reason, move a game to the right table, or change who played a seat
- Game status: submitted, review (East), disputed (Admin), confirmed, voided

## Seating
- Round 1: random, or seeded by rating
- Later rounds default, fixed rotation (SLMC rule): East moves up one table, West moves down one table, North slides to East, South stays. Incoming East takes North. Last table wraps to Table 1.
- Alternate: ranked seating (ranks 1 to 4 at Table 1, etc.) with optional "avoid repeat opponents" swap pass
- Uneven counts: subs first, then the fewest 3-player tables at the bottom of the room. Rotation carries 3-player tables. 5 players cannot be seated. No byes.
- Admin can swap seats, put a sub in any seat (even mid-round), remove a player (blocked below 3), add a late arrival to a 3-player table
- Warn when seated players are absent, and when standings or attendance change after tables are built (one-tap Regenerate)

## Standings
- Session view and season view (sum of sessions), live as games confirm
- Tie-breakers: most mahjongs in counted games, then fewest throw-ins, then shared rank shown as "T-2", listed alphabetically
- TV: movement arrows; alternates tonight's top 10 with season top 10

## Check-in, roster, subs
- Check-in: phone "I'm here", "Running late", Admin check-in / no-show / mark out / undo, walk-ins, CSV import, QR code on TV and Roster (public URL on our domain)
- Roster: add, edit, delete players; tap a table to see who is seated there
- Org-level sub pool with per-session availability set by each sub
- Players request a sub for the rest of a session or a future session, optionally naming one. Admin approves, declines or reassigns.
- Marking a seated player out prompts for a sub
- Sub scores credit the registered player; each game records who actually played
- Sub assignments draft a message with a Copy button (no sending)

## Data model notes (beyond spec section 8)
- Session has date and number
- Per-session subs: subFor[session][player] = { sub, fromRound }
- Game seats store both credited player and actual player
- Audit log table
- Sub availability by session

## Export
- CSV: season rank, season totals, each session's points, this session's round scores

## Open questions (do not decide these; ask me)
- Jokerless bonus +10 or +20? Penalty with 2+ exposures -20 or -25? Same penalty at 4 exposures?
- Auto-confirm timer length
- False mahjong / dead hand penalty
- Do sub-played games show in the sub's public history?
- Season standings: all sessions or best N of M?
