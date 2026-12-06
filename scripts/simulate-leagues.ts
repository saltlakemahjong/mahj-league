// Season simulation: 3 fake leagues (20 / 28 / 40 players) over 3 weeks, run through the
// app's real scoring, seating, sub and standings code (lib/*.ts). No database: nothing is saved.
//
// Each week has absences, uneven counts (subs and 3-player tables), a booked sub, a player who
// leaves mid-round and is replaced by a sub, a late joiner (week 2), a game voided by "call time",
// and an Admin score correction to a past game (week 3).
//
// After each week it checks the standings against a separate, by-hand count and prints any problem.
//
// Run:  node scripts/simulate-leagues.ts          (prints the checks)
//       node scripts/simulate-leagues.ts --json   (also writes the standings to .data/simulation.json)

import { mkdirSync, writeFileSync } from "node:fs";
import {
  NMJL_DEFAULT, correctGame, seatsFromTable, withPoints, type Game, type GameAnswers, type ScoringRules,
} from "../lib/games.ts";
import { WINDS, buildSeating, pairsFrom, rotate, seatedIds, seededRng, tableSizes, type Layout, type Method, type Wind } from "../lib/seating.ts";
import { addToTable, putInSub, type RoundSeats } from "../lib/seat-edits.ts";
import { computeStandings, movement, rankLabel, rankingFrom, type Standing } from "../lib/standings.ts";
import { allStandIns, applyStandIns, type Booking } from "../lib/subs.ts";

const rng = seededRng(2027);
const pick = <T>(l: T[]) => l[Math.floor(rng() * l.length)];
const COUNTED = 3;
const RULES: ScoringRules = NMJL_DEFAULT;

// ---------- People ----------
const FIRST = ["Ada", "Bea", "Cora", "Dot", "Edie", "Fay", "Gail", "Hope", "Iris", "June", "Kit", "Lou", "Mae", "Nell", "Opal",
  "Pearl", "Quinn", "Rose", "Sue", "Tess", "Uma", "Vera", "Wren", "Xena", "Yara", "Zoe", "Anne", "Beth", "Cleo", "Dina",
  "Ella", "Flo", "Gwen", "Hazel", "Ivy", "Jill", "Kay", "Lena", "Mia", "Nora", "Olive", "Polly", "Ruth", "Sara", "Tina",
  "Ursa", "Viv", "Willa", "Alma", "Bonnie", "Carla", "Daisy", "Esme", "Frida", "Greta", "Hilda", "Inez", "Joy", "Kira", "Liz",
  "Mona", "Nina", "Oona", "Pia", "Rita", "Sage", "Tara", "Una", "Vida", "Wanda", "Yvette", "Zelda", "Amy", "Bree", "Cass",
  "Dee", "Eve", "Gia", "Hana", "Jo", "Kat", "Lia", "Meg", "Nan", "Ora", "Peg", "Roz", "Sal", "Ten", "Val", "Win", "Ava"];
const LAST = ["Adams", "Baker", "Clark", "Diaz", "Evans", "Ford", "Gray", "Hill", "Irwin", "Jones", "King", "Lane", "Moore",
  "Nash", "Owens", "Park", "Quill", "Reed", "Stone", "Turner", "Upton", "Vance", "Wells", "Young", "Zane"];
const names = new Map<string, string>();
let nextName = 0;
const person = (prefix: string) => {
  const id = `${prefix}${nextName}`;
  names.set(id, `${FIRST[nextName % FIRST.length]} ${LAST[(nextName * 7) % LAST.length]}`);
  nextName++;
  return id;
};
// Club-wide sub pool (shared by all three leagues).
const SUBS = ["Sam", "Sid", "Sky", "Sol", "Syd"].map((n, i) => {
  const id = `sub${i}`;
  names.set(id, `${n} (sub)`);
  return id;
});

// ---------- A league as the database would hold it ----------
type Round = { number: number; method: Method; layout: Layout; credited: Record<string, string> };
type LeagueSession = { number: number; rounds: Round[]; here: Set<string>; arrived: string[]; bookings: Booking[]; out: Set<string> };
type League = {
  name: string; method: Method; round1: Method; avoidRepeats: boolean;
  registered: Set<string>; leagueSessions: LeagueSession[]; games: (Game & { round_id: string; leagueSession: number; round_number: number })[];
  audit: { reason: string; action: string; gameId: string }[];
  log: string[];
};

const problems: string[] = [];
const fail = (league: League, week: number, msg: string) => problems.push(`${league.name}, week ${week}: ${msg}`);

function newLeague(name: string, size: number, method: Method, round1: Method): League {
  const reg = new Set(Array.from({ length: size }, () => person("p")));
  return { name, method, round1, avoidRepeats: true, registered: reg, leagueSessions: [], games: [], audit: [], log: [] };
}

// ---------- The same steps the app takes (lib/current-session.ts + app/admin/league-actions.ts) ----------
function hereIds(L: League, n: LeagueSession) {
  const earlier = new Set(n.rounds.flatMap((r) => seatedIds(r.layout)));
  const order = (id: string) => n.arrived.indexOf(id);
  const isHere = (id: string) => n.here.has(id) && !n.out.has(id);
  const players = [...L.registered].filter(isHere).sort((a, b) => order(a) - order(b));
  const subs = SUBS.filter(isHere).sort((a, b) => order(a) - order(b)).sort((a, b) => Number(earlier.has(b)) - Number(earlier.has(a)));
  return { players, subs };
}

function standingsUpTo(L: League, leagueSession: number, onlyLeagueSession?: number) {
  const games = L.games.filter((g) => (onlyLeagueSession ? g.leagueSession === onlyLeagueSession : g.leagueSession <= leagueSession));
  return computeStandings(games, { counted: COUNTED, names, registered: L.registered, include: onlyLeagueSession ? undefined : L.registered });
}

/** buildRoundAction: seat the round and work out whose score each seat counts for. */
function buildRound(L: League, n: LeagueSession, number: number): Round {
  const method = number === 1 ? (n.number === 1 ? "random" : L.round1) : L.method;
  let ranking: string[] = [];
  if (method === "ranked" || method === "seeded") {
    const leagueSessionStandings = method === "ranked" ? rankingFrom(standingsUpTo(L, n.number, n.number)) : [];
    ranking = leagueSessionStandings.length ? leagueSessionStandings : rankingFrom(standingsUpTo(L, n.number - 1));
  }
  const before = n.rounds.filter((r) => r.number < number);
  const isHere = (id: string) => n.here.has(id) && !n.out.has(id);
  const standIns = allStandIns(n.bookings, n.rounds, number, isHere);
  const { players, subs, previous, ranking: order } = applyStandIns(
    { ...hereIds(L, n), previous: before.at(-1)?.layout, ranking }, standIns);
  const r = buildSeating({
    method, players, subs, previous, ranking: order, rng,
    metBefore: pairsFrom(before.map((x) => x.layout)), avoidRepeats: L.avoidRepeats,
  });
  if (!r.ok) throw new Error(`${L.name} session ${n.number} round ${number}: ${r.error}`);
  const subFor = new Map<string, string>();
  for (const x of before) for (const tb of x.layout) for (const [w, id] of Object.entries(tb.seats)) {
    const credit = x.credited[`${tb.table}${w}`];
    if (id && credit) subFor.set(id, credit);
  }
  for (const [player, sub] of standIns) subFor.set(sub, player);
  const credited: Record<string, string> = {};
  for (const tb of r.layout) for (const [w, id] of Object.entries(tb.seats)) {
    if (id && subFor.has(id) && !seatedIds(r.layout).includes(subFor.get(id)!)) credited[`${tb.table}${w}`] = subFor.get(id)!;
  }
  const round = { number, method, layout: r.layout, credited };
  n.rounds.push(round);
  checkRound(L, n, round, players, subs, previous);
  return round;
}

// ---------- Playing games ----------
const HANDS = [25, 25, 25, 30, 30, 35, 40, 50];
function randomAnswers(winds: Wind[]): GameAnswers {
  if (rng() < 0.08) return { outcome: "wall" };
  const winner = pick(winds);
  const selfPick = rng() < 0.2;
  const singles = rng() < 0.1;
  return {
    outcome: "mahjong", winner, hand_value: singles ? 50 : pick(HANDS), self_pick: selfPick,
    jokerless: singles ? "singles_pairs" : rng() < 0.12 ? "yes" : "no",
    thrower: selfPick ? null : pick(winds.filter((w) => w !== winner)), high_exposures: rng() < 0.5,
  };
}
let gameSeq = 0;
function playGame(L: League, n: LeagueSession, round: Round, table: number, game_number: number, status: Game["status"] = "confirmed") {
  const seats = seatsFromTable(round.layout, round.credited, table);
  const answers = randomAnswers(seats.map((s) => s.wind));
  const g = {
    id: `g${gameSeq++}`, round_id: `${L.name}|${n.number}|${round.number}`, leagueSession: n.number, round_number: round.number,
    table, game_number, status, answers, seats: withPoints(seats, answers, RULES),
  };
  L.games.push(g);
  return g;
}
function playTable(L: League, n: LeagueSession, round: Round, table: number, from = 1, to = 4) {
  for (let k = from; k <= to; k++) playGame(L, n, round, table, k);
}

// ---------- Checks ----------
function checkRound(L: League, n: LeagueSession, r: Round, players: string[], subs: string[], previous?: Layout) {
  const w = n.number;
  const seated = seatedIds(r.layout);
  if (new Set(seated).size !== seated.length) fail(L, w, `round ${r.number}: someone is seated twice`);
  for (const p of players) if (!seated.includes(p)) fail(L, w, `round ${r.number}: ${names.get(p)} is here but has no seat (no byes)`);
  for (const p of seated) if (n.out.has(p) || !n.here.has(p)) fail(L, w, `round ${r.number}: ${names.get(p)} is seated but not here`);
  const sizes = r.layout.map((t) => t.size);
  const want = tableSizes(seated.length);
  if (JSON.stringify(sizes) !== JSON.stringify(want)) fail(L, w, `round ${r.number}: table sizes ${sizes} (expected ${want})`);
  for (const t of r.layout) {
    const n4 = WINDS.filter((x) => t.seats[x]).length;
    if (n4 !== t.size) fail(L, w, `round ${r.number} table ${t.table}: ${n4} people at a ${t.size}-seat table`);
  }
  const extraSubs = subs.length - seated.filter((id) => SUBS.includes(id) && subs.includes(id)).length;
  if (players.length % 4 !== 0 && extraSubs > 0 && seated.filter((id) => subs.includes(id)).length < Math.min(subs.length, (4 - (players.length % 4)) % 4)) {
    fail(L, w, `round ${r.number}: a sub was available but a 3-player table was used`);
  }
  // Rotation: anyone still here should be where the SLMC rule sends them (unless tables changed size).
  if (r.method === "rotation" && previous && previous.length === r.layout.length
    && previous.every((t, i) => t.size === r.layout[i].size)) {
    const expected = rotate(previous);
    for (const t of expected) for (const wd of WINDS) {
      const id = t.seats[wd];
      if (id && seated.includes(id) && r.layout[t.table - 1].seats[wd] !== id) {
        fail(L, w, `round ${r.number}: ${names.get(id)} should rotate to Table ${t.table} ${wd}`);
      }
    }
  }
}

/** Counts every player's points by hand, a different way from lib/standings.ts. */
function handCount(L: League, games: League["games"]) {
  const byPlayerRound = new Map<string, number[]>();
  for (const g of games) {
    if (g.status !== "confirmed") continue;
    for (const s of g.seats) {
      if (!L.registered.has(s.credited)) continue;
      const k = `${s.credited}|${g.round_id}`;
      byPlayerRound.set(k, [...(byPlayerRound.get(k) ?? []), s.points]);
    }
  }
  const total = new Map<string, number>();
  for (const [k, pts] of byPlayerRound) {
    const id = k.split("|")[0];
    const best = [...pts].sort((a, b) => b - a).slice(0, COUNTED).reduce((a, b) => a + b, 0);
    total.set(id, (total.get(id) ?? 0) + best);
  }
  return total;
}

function checkWeek(L: League, week: number) {
  const season = standingsUpTo(L, week);
  const hand = handCount(L, L.games.filter((g) => g.leagueSession <= week));
  if (season.length !== L.registered.size) fail(L, week, `standings list ${season.length} players, league has ${L.registered.size}`);
  for (const s of season) {
    if (!L.registered.has(s.member)) fail(L, week, `${s.name} is in the standings but isn't a registered player`);
    if ((hand.get(s.member) ?? 0) !== s.points) fail(L, week, `${s.name}: standings say ${s.points}, hand count says ${hand.get(s.member) ?? 0}`);
  }
  // Season = sum of sessions.
  const leagueSessions = Array.from({ length: week }, (_, i) => new Map(standingsUpTo(L, week, i + 1).map((s) => [s.member, s.points])));
  for (const s of season) {
    const sum = leagueSessions.reduce((a, m) => a + (m.get(s.member) ?? 0), 0);
    if (sum !== s.points) fail(L, week, `${s.name}: season ${s.points} but sessions add up to ${sum}`);
  }
  // Ranks: sorted, ties share a rank.
  for (let i = 1; i < season.length; i++) {
    const a = season[i - 1], b = season[i];
    if (a.points < b.points) fail(L, week, `ranking out of order at ${b.name}`);
    if (a.points === b.points && a.mahjongs === b.mahjongs && a.throwIns === b.throwIns && a.rank !== b.rank) fail(L, week, `${a.name} and ${b.name} are tied but ranked differently`);
  }
  // Every seat in every game: the person who played and the person credited.
  for (const g of L.games.filter((x) => x.leagueSession === week)) {
    for (const s of g.seats) {
      if (!L.registered.has(s.credited) && !SUBS.includes(s.played_by)) fail(L, week, `game ${g.id}: ${names.get(s.played_by)} credited to someone not registered`);
      if (SUBS.includes(s.played_by) && s.credited === s.played_by && L.registered.has(s.credited)) fail(L, week, `game ${g.id}: sub credited to themselves`);
    }
  }
}

// ---------- One session ----------
type Script = {
  absent: number;           // registered players who don't come
  subsHere: number;         // subs from the pool who check in
  booking?: boolean;        // an absent player books a sub for the whole session
  leaveMidRound?: boolean;  // a player leaves after game 2 of round 1; a sub takes the seat
  lateJoiner?: boolean;     // a brand-new player registers and arrives during round 1
  voidGame?: boolean;       // call time voids a game in progress in round 2
};

function runLeagueSession(L: League, week: number, s: Script) {
  const n: LeagueSession = { number: week, rounds: [], here: new Set(), arrived: [], bookings: [], out: new Set() };
  L.leagueSessions.push(n);
  const all = [...L.registered];
  const absent = new Set<string>();
  while (absent.size < s.absent) absent.add(pick(all));
  for (const id of all) if (!absent.has(id)) { n.here.add(id); n.arrived.push(id); }
  const subsThisLeagueSession = SUBS.slice(0, s.subsHere);
  for (const id of subsThisLeagueSession) { n.here.add(id); n.arrived.push(id); }
  L.log.push(`Week ${week}: ${absent.size} absent (${[...absent].map((x) => names.get(x)).join(", ")}), ${subsThisLeagueSession.length} subs checked in`);

  let bookedFor: string | undefined, bookedSub: string | undefined;
  if (s.booking) {
    bookedFor = [...absent][0];
    bookedSub = subsThisLeagueSession.at(-1)!;
    n.bookings.push({ player: bookedFor, sub: bookedSub, from_round: 1 });
    L.log.push(`  ${names.get(bookedFor)} booked ${names.get(bookedSub)} to play for her the whole session`);
  }

  // ---- Round 1 ----
  const r1 = buildRound(L, n, 1);
  let late: string | undefined, lateTable: number | undefined;
  if (s.lateJoiner) {
    late = person("p");
    L.registered.add(late);
    names.set(late, `${names.get(late)} (new)`);
    lateTable = r1.layout.find((t) => t.size === 3)?.table;
  }
  let leaver: string | undefined, leaverSeat: { table: number; wind: Wind } | undefined, standIn: string | undefined;
  if (s.leaveMidRound) {
    // A registered player at Table 1 who is playing for herself.
    const t = r1.layout[0];
    const wind = WINDS.find((w) => t.seats[w] && L.registered.has(t.seats[w]!) && !r1.credited[`${t.table}${w}`])!;
    leaverSeat = { table: t.table, wind };
    leaver = t.seats[wind]!;
    // A sub who isn't seated this round.
    standIn = SUBS.find((x) => !seatedIds(r1.layout).includes(x) && !n.here.has(x)) ?? SUBS.at(-1)!;
  }
  for (const t of r1.layout) {
    if (t.table === lateTable && late) {
      playTable(L, n, r1, t.table, 1, 1);
      const res = addToTable(r1, t.table, late);
      if (!res.ok) { fail(L, week, `late joiner: ${res.error}`); playTable(L, n, r1, t.table, 2, 4); continue; }
      Object.assign(r1, res.seats);
      n.here.add(late); n.arrived.push(late);
      L.log.push(`  ${names.get(late)} joined late, sat at Table ${t.table} after game 1`);
      playTable(L, n, r1, t.table, 2, 4);
    } else if (leaverSeat && t.table === leaverSeat.table) {
      playTable(L, n, r1, t.table, 1, 2);
      const res = putInSub(r1, leaverSeat, standIn!);
      if (!res.ok) { fail(L, week, `mid-round sub: ${res.error}`); playTable(L, n, r1, t.table, 3, 4); continue; }
      Object.assign(r1, res.seats);
      n.here.add(standIn!); n.arrived.push(standIn!); n.out.add(leaver!);
      L.log.push(`  ${names.get(leaver!)} left after game 2; ${names.get(standIn!)} took her seat`);
      playTable(L, n, r1, t.table, 3, 4);
    } else playTable(L, n, r1, t.table);
  }
  if (late && !lateTable) {
    n.here.add(late); n.arrived.push(late);
    L.log.push(`  ${names.get(late)} joined late (no 3-player table), seated from round 2`);
  }

  // ---- Round 2 ----
  const r2 = buildRound(L, n, 2);
  for (const t of r2.layout) {
    if (s.voidGame && t.table === r2.layout.length) {
      playTable(L, n, r2, t.table, 1, 2);
      playGame(L, n, r2, t.table, 3, "voided");
      L.log.push(`  Call time: Table ${t.table} game 3 voided`);
    } else playTable(L, n, r2, t.table);
  }

  // Session checks that need to know the story.
  if (bookedFor) {
    const mine = L.games.filter((g) => g.leagueSession === week && g.seats.some((x) => x.credited === bookedFor));
    if (!mine.length) fail(L, week, `${names.get(bookedFor)} booked a sub but got no games credited`);
    if (mine.some((g) => g.seats.some((x) => x.credited === bookedFor && x.played_by !== bookedSub))) fail(L, week, `${names.get(bookedFor)}'s seat was played by the wrong person`);
  }
  if (leaver && standIn) {
    const r2seat = r2.layout.flatMap((t) => WINDS.filter((w) => t.seats[w] === standIn).map((w) => `${t.table}${w}`))[0];
    if (r2seat && r2.credited[r2seat] !== leaver) fail(L, week, `round 2: ${names.get(standIn)} is seated but not scoring for ${names.get(leaver)}`);
    if (!r2seat) fail(L, week, `round 2: ${names.get(standIn)} wasn't kept on for ${names.get(leaver)}`);
    const r1games = L.games.filter((g) => g.round_id.endsWith(`|${week}|1`) && g.table === leaverSeat!.table);
    if (r1games.filter((g) => g.seats.some((x) => x.credited === leaver)).length !== 4) fail(L, week, `${names.get(leaver)} should be credited all 4 round-1 games`);
  }
  if (late && !L.games.some((g) => g.leagueSession === week && g.seats.some((x) => x.credited === late))) fail(L, week, `late joiner ${names.get(late)} has no games`);
  checkWeek(L, week);
}

// ---------- Week 3: Admin corrects a week-1 game ----------
function correction(L: League) {
  const g = L.games.find((x) => x.leagueSession === 1 && x.status === "confirmed" && x.answers.outcome === "mahjong" && x.seats.length === 4)!;
  const before = computeStandings(L.games, { counted: COUNTED, names, registered: L.registered, include: L.registered });
  const a = g.answers as Extract<GameAnswers, { outcome: "mahjong" }>;
  const newWinner = WINDS.find((w) => w !== a.winner && w !== a.thrower)!;
  const newThrower = WINDS.find((w) => w !== newWinner)!;
  const round = L.leagueSessions[0].rounds[g.round_number - 1];
  const r = correctGame(g, {
    reason: "Wrong winner entered; table confirmed after the session",
    answers: { ...a, winner: newWinner, thrower: newThrower, hand_value: 35, self_pick: false, jokerless: "no", high_exposures: false },
  }, {
    rules: RULES, layout: round.layout, credited: round.credited, registered: L.registered,
    roundGames: L.games.filter((x) => x.round_id === g.round_id),
  });
  if (!r.ok) { fail(L, 3, `correction refused: ${r.error}`); return; }
  const noReason = correctGame(g, { reason: "  ", answers: a }, {
    rules: RULES, layout: round.layout, credited: round.credited, registered: L.registered, roundGames: [],
  });
  if (noReason.ok) fail(L, 3, "a correction with no reason was accepted");
  Object.assign(g, r.game);
  L.audit.push({ reason: r.audit.reason, action: r.audit.action, gameId: g.id });
  const w = (id: Wind) => names.get(g.seats.find((x) => x.wind === id)!.credited);
  L.log.push(`  Admin corrected week 1, round ${g.round_number}, Table ${g.table}, game ${g.game_number}: winner ${w(a.winner)} ${a.hand_value} → ${w(newWinner)} 35 (reason logged)`);
  const after = computeStandings(L.games, { counted: COUNTED, names, registered: L.registered, include: L.registered });
  const touched = new Set(g.seats.map((x) => x.credited));
  for (const s of after) {
    const was = before.find((x) => x.member === s.member)!;
    if (!touched.has(s.member) && was.points !== s.points) fail(L, 3, `${s.name}'s total changed but she wasn't in the corrected game`);
  }
  return g.id;
}

// ---------- Run ----------
const leagues = [
  newLeague("Monday Mahj League", 20, "rotation", "random"),
  newLeague("Wednesday League", 28, "rotation", "seeded"),
  newLeague("Friday Social", 40, "rotation", "random"),
];
const weeks: { league: string; week: number; standings: (Standing & { label: string; move: number | null })[] }[] = [];

for (const L of leagues) {
  let prev: Standing[] | null = null;
  const plan: Script[] = [
    { absent: 3, subsHere: 2, voidGame: true },                                  // uneven count, subs fill
    { absent: 2, subsHere: 1, booking: true, leaveMidRound: true, lateJoiner: true }, // booked sub, 3-player table for the late joiner
    { absent: 1, subsHere: 1 },
  ];
  plan.forEach((s, i) => {
    const week = i + 1;
    if (week === 3) correction(L);
    runLeagueSession(L, week, s);
    const now = standingsUpTo(L, week);
    const moves = movement(now, prev);
    weeks.push({ league: L.name, week, standings: now.map((x) => ({ ...x, label: rankLabel(x), move: moves.get(x.member) ?? null })) });
    prev = now;
  });
}

// ---------- Report ----------
for (const L of leagues) {
  console.log(`\n== ${L.name} (${L.registered.size} players) ==`);
  for (const line of L.log) console.log(line);
  for (const w of weeks.filter((x) => x.league === L.name)) {
    console.log(`  Week ${w.week} top 5: ${w.standings.slice(0, 5).map((s) => `${s.label}. ${s.name} ${s.points}`).join(" | ")}`);
  }
}
console.log(problems.length ? `\n${problems.length} PROBLEM(S):\n- ${problems.join("\n- ")}` : "\nAll checks passed.");
if (process.argv.includes("--json")) {
  mkdirSync(".data", { recursive: true });
  writeFileSync(".data/simulation.json", JSON.stringify({ weeks, logs: leagues.map((L) => ({ league: L.name, log: L.log, audit: L.audit })), problems }, null, 2));
}
process.exitCode = problems.length ? 1 : 0;
