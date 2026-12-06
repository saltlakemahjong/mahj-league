# GAPS: app vs. designs, prototype handoff and CLAUDE.md

Audited 2026-11-28 on localhost (SLMC club, Monday Mahj · Session 1).
Sources: the 14 design boards in `mahj-league-app-designs/`, `PROTOTYPE-HANDOFF.md`, `Mahjong Tournament App Product Spec v1.pdf`, and `CLAUDE.md`.

**Groups:** **MUST** = used by an Admin, player or the TV during a league session · **SHOULD** = before selling (club/owner features, polish) · **LATER** = nice to have · **KATIE** = Katie does it in Club settings → Branding (no code)
**Status:** Missing = not in the app · Partly = some of it is there

Fixed so far: TV table assignments, and (2026-11-28) the 7 items marked "Built 2026-11-28" below.

---

## Phone · 1 Check-in (Main)
- [ ] **KATIE** · Branding, no code · SLMC look is off: phones, Admin and TV show the product default (Inter font, teal, plain header). Design has the striped header with scallop, Fraunces/Montserrat, sage/slate. *Fix in Club settings → Branding (no code).*
- [ ] **KATIE** · Branding, no code · SLMC logo not uploaded (initials "SLM" shown). *Club settings → Branding.*
- [ ] **SHOULD** · Missing · Session band under the header ("Session 2 · Tue, Dec 1").
- [ ] **LATER** · Missing · Doors / play-starts time for a session (no field for it).
- [ ] **LATER** · Missing · "Players checked in 27 of 36" counter on the phone.

## Phone · 2 My Table
- [x] **MUST** · Built 2026-11-28 · "Game 2 of 4" counter for the table ("All 4 games played" when done).
- [ ] **SHOULD** · Missing · Bottom tab bar (My Table · Score · Standings · Sub). Today everything is one long page.
- [ ] **SHOULD** · Partly · Round timer pinned at the top of every phone screen (now only inside the table card).
- [ ] **LATER** · Missing · Table picture with names around the 4 seats (now a text line).

## Phone · 3a Enter Score
- [x] Built · guided taps, hand values 25–55 + Other, self-pick, jokerless (+ Singles & Pairs), thrower, exposures, live preview.
- [x] **MUST** · Built 2026-11-28 · If East's phone dies, any seated player taps "East can't enter it?" and enters the game (East confirms it). The Admin can too: Score corrections → Enter a game for a table (reason required, saved as confirmed). Fixing a flagged game stays with East.
- [ ] **LATER** · Missing · Pick the hand from the card by year (spec Phase 3).

## Phone · 3b Confirm Score
- [x] Built · "Look right?" review, Submit / Go back, tablemates Confirm or Flag with a note, auto-confirm, East fixes or sends to Admin.

## Phone · 4 Standings
- [x] **MUST** · Built 2026-11-28 · Player standings screen ("See standings" on the phone): This session / Season toggle, "your rank" card (points, mahjongs, throw-ins, up/down since last round / last session), full leaderboard with your row highlighted and a YOU tag. Sample: /demo/standings.
- [ ] **SHOULD** · Missing · My game history (games, points, wins, throw-ins) across seasons.

## Phone · 5a Request a Sub / 5b Sub Requested
- [x] Built · pick a session, rest-of-session from a round, optionally name a sub, cancel, subs set their own availability.
- [ ] **LATER** · Partly · "Sub Requested" step-by-step timeline (sent → contact sub → approved → checks in).
- [ ] **LATER** · Missing · Subs join the pool themselves from a link (Admin adds them today).

## Phone · Sign-in
- [x] Built · tap name, 4-digit PIN, stays signed in all season, Admin PIN reset.
- [ ] **SHOULD** · Missing · Personal QR per player that signs them straight in (show or print).

---

## Admin · Top bar (on every design board)
- [ ] **SHOULD** · Missing · Session status bar: "Session 2 of 5 · Round 1 of 2 live", dispute count, sub-request count, Open TV display, and links to the session's screens (Check-in, Tables, Round control, Corrections) from anywhere.

## Admin · A Round control (AdminRound)
- [x] Built · timer, Pause, +5 min, Call time (voids games in play), Undo, closes session and opens the next.
- [x] **MUST** · Built 2026-11-28 · Table status grid: games done per table (2 of 4), In play, Waiting on confirm, East checking, Disputed, Done. Tap a table with a problem to open that game. Sample: /demo/round-control.
- [x] **MUST** · Built 2026-11-28 · "Needs you" list: disputes (with who flagged and what they said), games waiting on a confirm (with who hasn't confirmed), this session's sub requests. Each links straight to that game in Score corrections, or the request on Subs.
- [x] **MUST** · Built 2026-11-28 · Admin confirms a game tablemates haven't: Score corrections → "Waiting for tablemates" → Confirm this game (reason required, audit log).
- [x] **MUST** · Built 2026-11-28 · Start timer warns and blocks when a seated player isn't checked in (names shown, links to Check-in and Seating).

## Admin · A Score corrections (AdminCorrections)
- [x] Built · edit any game with a required reason, move to another table, change who played a seat, void, audit log.
- [ ] **SHOULD** · Partly · No "Flagged" filter; disputed games aren't pulled to the top with the flag note shown first.
- [ ] **LATER** · Missing · Quick reason buttons (Self-pick missed, Wrong winner…) on top of the free-text reason.

## Admin · A Table assignments (AdminTables)
- [x] Built · Rotation / Ranked / Random, Regenerate, post to phones, swap seats, sub into a seat, remove (not below 3), late arrival, absent warning.
- [ ] **SHOULD** · Partly · Warn when **standings** change after tables are built (only attendance changes warn today).
- [ ] **SHOULD** · Missing · Marking a seated player Out doesn't prompt for a sub (has to be done separately on Seating).
- [ ] **SHOULD** · Partly · Swap by drag or tap-two-players (today two dropdowns).
- [ ] **LATER** · Missing · Rank number and "MOVED" tag on each seat; browse any past session/round's tables.

## Admin · A Roster (AdminRoster)
- [x] Built · add, edit, delete, CSV import with column matching and duplicate matching, PIN reset, this session's table per player.
- [ ] **LATER** · Missing · Check-in status + filter chips on the Roster (they live on the Check-in page instead).
- [ ] **LATER** · Missing · Skill level field.

## Admin · A Season setup (AdminSetup)
- [x] Built · name, dates, how often, sessions, rounds, minutes, games, best-N count, all scoring values, auto-confirm, seating methods incl. avoid repeat opponents.
- [ ] **SHOULD** · Missing · One-day Tournaments (separate from leagues). Plans already promise them.
- [ ] **LATER** · Missing · Saved scoring presets and card year.
- [ ] **LATER** · Missing · "Who keeps score" (East / any player) and "late arrival points per missed game" settings.
- [ ] **LATER** · Missing · Save draft vs. Save and publish.

## Admin · A Sub requests (AdminSubs)
- [x] Built · approve, decline, assign someone else, book a sub yourself, Copy message, sub pool with availability.
- [ ] **SHOULD** · Partly · "Book a sub yourself" offers Rounds 2–6 even when a session has 2 rounds.
- [ ] **LATER** · Missing · "Subbed 4 times" count next to each sub.

## Admin · Check-in
- [x] Built · Here / Late / Out / No-show / Undo, walk-ins, QR on TV.

## Admin · Export
- [x] Built · CSV with season rank, totals, each session, this session's rounds.

---

## TV · Display
- [x] Built · round timer, this session top 10 ↔ season top 10, movement arrows, T-ranks, check-in QR before tables are posted.
- [x] **MUST** · Built 2026-11-28 · Table assignments on the TV ("Find your name": Table 1 E/S/W/N…).
- [ ] **SHOULD** · Partly · Rotate check-in QR / tables / standings during the session (QR disappears once tables post).
- [x] **MUST** · Built 2026-11-28 · Private TV link with no login (Admin → Player sign-in QR → TV screen link): Copy, Open TV, Make a new link (old one stops working). Shows the current session by itself every week; asks which league if several are open. View only.

---

## Club settings & Platform Owner
- [x] Built · club details, branding with live phone/TV preview and contrast check, Admins, plan notice, Season Pass lock, Platform Owner console with view-as and audit.
- [ ] **SHOULD** · Missing · Each club's own subdomain / custom domain (league.saltlakemahjongclub.com).
- [ ] **LATER** · Missing · Stripe checkout (manual billing is the plan for now).
- [ ] **LATER** · Missing · Email notifications (Phase 2).
- [ ] **LATER** · Missing · Offline score entry with sync, lifetime stats / cross-club rankings (spec Phase 3).

---

## Prototype handoff check

Every feature in `PROTOTYPE-HANDOFF.md`, marked against the app.

| Feature | Status |
|---|---|
| Roles: Player phone, Admin console, TV | Built |
| League season with dated sessions | Built |
| One-day tournament | Missing (SHOULD, listed above) |
| Logo upload on phones, Admin, TV | Built (SLMC logo not uploaded yet) |
| Editable scoring values, NMJL defaults | Built |
| Guided entry, live preview, "Look right?" | Built |
| 2 rounds, 4 games / 60 min, best 3 | Built |
| Server timer, pause, +5 min | Built |
| Call time voids game in play, locks entry | Built |
| Final call time saves session, opens next, undo | Built |
| Tablemates confirm, auto-confirm 5 min | Built |
| Flag goes to East, East fixes or sends to Admin | Built |
| Admin corrects any game with reason, audit log | Built |
| Admin moves a game to another table / changes who played | Built |
| Round 1 random or seeded | Built |
| Fixed rotation (SLMC rule), wraps | Built |
| Ranked seating + avoid repeat opponents | Built |
| Uneven counts: subs first, then 3-player tables; 5 can't be seated | Built (37-player test passes) |
| Tap to swap seats | Partly (dropdowns) |
| Sub into any seat, remove (not below 3), late arrival | Built |
| Warning: seated players absent | Built (Seating, and Start timer blocks) |
| Warning: standings changed after tables built | Missing (SHOULD, listed above) |
| Session and season standings, live | Built (Admin, TV and phone) |
| Tie-breakers and "T-2" | Built |
| TV arrows, this session ↔ season top 10 | Built |
| Phone "I'm here" / "Running late" | Built |
| Admin check-in, no-show, mark out, undo, walk-ins | Built |
| CSV import | Built (any CSV, Admin matches columns) |
| QR on TV and Roster | Built |
| Roster add / edit / delete | Built |
| Tap a table to see who's seated there | Built |
| Sub pool with per-session availability | Built |
| Player requests sub (rest of session or future session), names one | Built |
| Admin approves, declines, assigns someone else | Built |
| Marking a seated player out prompts for a sub | Missing (SHOULD, listed above) |
| Sub scores credit the player; game records who played | Built |
| Drafted message with Copy button | Built (one message, usable for text or email) |
| CSV export | Built |

**Stress tests from the handoff**

| Test | Status |
|---|---|
| 1. 37 players seated once, rotation and ranked | Built (automated test) |
| 2. No-shows after tables posted: Start warns and blocks | Built 2026-11-28 |
| 3. Player leaves mid-round, sub finishes, credit correct | Built |
| 4. Ties resolved by throw-ins, full ties share rank | Built (automated test) |
| 5. Past score corrected after next tables built → Regenerate prompt | Missing (same as standings warning) |
| 6. Score on wrong table, Admin moves it | Built |

**Handoff items replaced by CLAUDE.md decisions (not gaps):** magic-link login (now name + PIN), real SMS/email sending (now Copy only), Month/Day/Year dropdowns (now date picker + "how often").

---

## Totals

| Group | Open | Done |
|---|---|---|
| MUST for Session 1 | 0 | 9 |
| KATIE (Branding, no code) | 2 | 0 |
| SHOULD before selling | 14 | 0 |
| LATER | 17 | 0 |
| **Total** | **33** | **9** |

Open questions in CLAUDE.md (jokerless +10/+20, penalties, auto-confirm length, dead hand, sub history, best N of M) are Katie's calls, not gaps.
