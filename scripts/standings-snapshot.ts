// Standings snapshot: saves every season's standings (season and each session) for every club,
// so a database change can be checked for "nothing about the scores changed".
//
// Run before a migration:  node --no-warnings scripts/standings-snapshot.ts before
// Run after it:            node --no-warnings scripts/standings-snapshot.ts after
// Compare the two:         node --no-warnings scripts/standings-snapshot.ts compare
//
// Files go to .data/standings-<name>.json (not committed). Read-only: it never writes to the database.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { computeStandings, rankLabel, seasonStandings, type StandingGame } from "../lib/standings.ts";
import type { GameAnswers } from "../lib/games.ts";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function all<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(cols).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(data as T[]));
    if (data.length < 1000) return out;
  }
}

type Line = { rank: string; name: string; points: number; mahjongs: number; throwIns: number; games: number };
type SeasonSnap = { club: string; league: string; season: string; season_standings: Line[]; sessions: Record<string, Line[]>;
  games: Record<string, string> };
type Snap = Record<string, SeasonSnap>; // by season id

async function snapshot(): Promise<Snap> {
  const [orgs, events, seasons, sessions, rounds, tables, members, regs] = await Promise.all([
    all<{ id: string; name: string }>("organizations", "id,name"),
    all<{ id: string; name: string }>("events", "id,name"),
    all<{ id: string; organization_id: string; event_id: string; name: string; games_counted: number; standings_mode?: string }>("seasons", "*"),
    all<{ id: string; season_id: string; number: number; status: string }>("sessions", "id,season_id,number,status"),
    all<{ id: string; session_id: string; number: number }>("rounds", "id,session_id,number"),
    all<{ id: string; round_id: string; table_number: number }>("round_tables", "id,round_id,table_number"),
    all<{ id: string; first_name: string; last_name: string }>("members", "id,first_name,last_name"),
    all<{ season_id: string; member_id: string }>("season_registrations", "season_id,member_id"),
  ]);
  // Table number: from the table record when games have table_id (after Batch D1), else the old column.
  let games: { id: string; round_id: string; table_number: number; table_id?: string; game_number: number; status: string; answers: GameAnswers }[];
  try { games = await all("games", "id,round_id,table_number,table_id,game_number,status,answers"); }
  catch { games = await all("games", "id,round_id,table_number,game_number,status,answers"); }
  const seats = await all<{ game_id: string; wind: "E" | "S" | "W" | "N"; credited_member_id: string; played_by_member_id: string; points: number }>(
    "game_seats", "game_id,wind,credited_member_id,played_by_member_id,points");
  const tableNo = new Map(tables.map((t) => [t.id, t]));
  const names = new Map(members.map((m) => [m.id, `${m.first_name} ${m.last_name}`.trim()]));
  const roundById = new Map(rounds.map((r) => [r.id, r]));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));
  const seatsBy = new Map<string, typeof seats>();
  for (const s of seats) seatsBy.set(s.game_id, [...(seatsBy.get(s.game_id) ?? []), s]);

  const out: Snap = {};
  for (const season of seasons) {
    const sGames = games.filter((g) => sessionById.get(roundById.get(g.round_id)?.session_id ?? "")?.season_id === season.id);
    const asStanding = sGames.map((g) => ({
      status: g.status, answers: g.answers, round_id: g.round_id,
      seats: (seatsBy.get(g.id) ?? []).map((s) => ({ wind: s.wind, credited: s.credited_member_id, played_by: s.played_by_member_id, points: s.points })),
    })) as StandingGame[];
    const registered = new Set(regs.filter((r) => r.season_id === season.id).map((r) => r.member_id));
    const opts = { counted: season.games_counted ?? 3, names, registered };
    const line = (s: ReturnType<typeof computeStandings>[number]): Line =>
      ({ rank: rankLabel(s), name: s.name, points: s.points, mahjongs: s.mahjongs, throwIns: s.throwIns, games: s.games });
    const seasonSessions = sessions.filter((s) => s.season_id === season.id).sort((a, b) => a.number - b.number);
    const sessionOfGame = (g: StandingGame) => roundById.get(g.round_id)!.session_id;
    const perSession: Record<string, Line[]> = {};
    for (const s of seasonSessions) {
      const gs = asStanding.filter((g) => sessionOfGame(g) === s.id);
      if (gs.length) perSession[`Session ${s.number}`] = computeStandings(gs, opts).map(line);
    }
    const seasonRows = typeof seasonStandings === "function"
      ? seasonStandings(asStanding, {
        ...opts, include: registered, mode: (season.standings_mode as "total" | "drop_lowest") ?? "total",
        sessionOf: (g) => sessionOfGame(g),
        played: seasonSessions.filter((s) => s.status !== "scheduled").map((s) => s.id),
      })
      : computeStandings(asStanding, { ...opts, include: registered });
    const gameTables: Record<string, string> = {};
    for (const g of sGames) {
      const r = roundById.get(g.round_id)!;
      const t = g.table_id ? tableNo.get(g.table_id) : undefined;
      if (g.table_id && (!t || t.round_id !== g.round_id)) throw new Error(`Game ${g.id} points at a table in another round`);
      gameTables[g.id] = `Session ${sessionById.get(r.session_id)!.number} · Round ${r.number} · Table ${t ? t.table_number : g.table_number} · Game ${g.game_number}`;
    }
    out[season.id] = {
      club: orgs.find((o) => o.id === season.organization_id)?.name ?? "?",
      league: events.find((e) => e.id === season.event_id)?.name ?? "?",
      season: season.name, season_standings: seasonRows.map(line), sessions: perSession, games: gameTables,
    };
  }
  return out;
}

const mode = process.argv[2];
mkdirSync(".data", { recursive: true });
if (mode === "before" || mode === "after") {
  const snap = await snapshot();
  writeFileSync(`.data/standings-${mode}.json`, JSON.stringify(snap, null, 2));
  const n = Object.values(snap).reduce((k, s) => k + Object.keys(s.games).length, 0);
  console.log(`Saved .data/standings-${mode}.json: ${Object.keys(snap).length} seasons, ${n} games.`);
} else if (mode === "compare") {
  const a = JSON.parse(readFileSync(".data/standings-before.json", "utf8")) as Snap;
  const b = JSON.parse(readFileSync(".data/standings-after.json", "utf8")) as Snap;
  let problems = 0;
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[id], y = b[id];
    const title = `${(x ?? y).club} › ${(x ?? y).league} › ${(x ?? y).season}`;
    // Games are compared by id, so the order the database lists them in doesn't matter.
    const sorted = (v?: SeasonSnap) => v && { ...v, games: Object.fromEntries(Object.entries(v.games).sort()) };
    const same = JSON.stringify(sorted(x)) === JSON.stringify(sorted(y));
    if (!same) problems++;
    console.log(`\n${same ? "SAME   " : "CHANGED"}  ${title}`);
    const rows = (x ?? y).season_standings;
    if (!rows.length) { console.log("         (no players yet)"); continue; }
    console.log("         Rank  Player                    Before  After");
    for (const r of rows) {
      const after = y?.season_standings.find((z) => z.name === r.name);
      console.log(`         ${r.rank.padEnd(5)} ${r.name.padEnd(25)} ${String(r.points).padStart(6)} ${String(after?.points ?? "—").padStart(6)}${after?.rank !== r.rank ? `  (rank now ${after?.rank})` : ""}`);
    }
  }
  console.log(problems ? `\n${problems} season(s) CHANGED.` : "\nEvery season matches: standings, session standings and every game's table.");
  process.exitCode = problems ? 1 : 0;
} else {
  console.log("Use: before | after | compare");
}
