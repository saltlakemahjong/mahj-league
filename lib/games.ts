// Scoring and game rules. Pure functions, no database (tested in lib/games.test.ts).
// The server always recomputes points from the answers; it never trusts points sent from a phone.
//
// Rules (from CLAUDE.md, NMJL default preset; every value is editable per league):
// - Winner gets the card value, + self-pick bonus, + jokerless bonus (Singles & Pairs don't get it).
// - Thrower of the winning tile loses the low penalty if the winner had 0-1 exposures,
//   the high penalty if 2 or more. No penalty on a self-pick.
// - Wall game: every player gets the wall game points.
import { WINDS, type Layout, type Wind } from "./seating.ts";

export type ScoringRules = {
  self_pick_bonus: number;
  jokerless_bonus: number;
  throw_penalty_low: number;   // winner had 0-1 exposures
  throw_penalty_high: number;  // winner had 2+ exposures
  wall_game_points: number;
  max_games: number;           // games per table per round
};
/** Rules for one round. "Time limit" rounds: max_games is only a safety cap; tables play until time is called. */
export type RoundRules = ScoringRules & { until_time?: boolean };

export const NMJL_DEFAULT: ScoringRules = {
  self_pick_bonus: 10, jokerless_bonus: 10, throw_penalty_low: 10, throw_penalty_high: 20,
  wall_game_points: 10, max_games: 4,
};

export type GameStatus = "submitted" | "review" | "disputed" | "confirmed" | "voided";
export type Jokerless = "yes" | "no" | "singles_pairs";

/** What East taps in. */
export type GameAnswers =
  | { outcome: "wall" }
  | {
    outcome: "mahjong";
    winner: Wind;
    hand_value: number;
    self_pick: boolean;
    jokerless: Jokerless;
    thrower: Wind | null;       // null on a self-pick
    high_exposures: boolean;    // winner had 2 or more groups showing
  };

export type GameSeat = { wind: Wind; credited: string; played_by: string; points: number };

/** A game as stored. Seats are copied from the table when the game is entered. */
export type Game = {
  id: string; round_number: number; table: number; game_number: number;
  status: GameStatus; answers: GameAnswers; seats: GameSeat[];
};

export type Check = { ok: true } | { ok: false; error: string };

/** Winds that have someone in them at this table. */
export const windsAt = (layout: Layout, table: number): Wind[] => {
  const t = layout.find((x) => x.table === table);
  return t ? WINDS.filter((w) => t.seats[w]) : [];
};

export function checkAnswers(a: GameAnswers, winds: Wind[]): Check {
  if (a.outcome === "wall") return { ok: true };
  if (!winds.includes(a.winner)) return { ok: false, error: "Pick who got mahjong." };
  if (!Number.isInteger(a.hand_value) || a.hand_value < 1 || a.hand_value > 500) return { ok: false, error: "Enter the hand value from the card." };
  if (a.self_pick && a.thrower) return { ok: false, error: "A self-picked hand has no thrower." };
  if (!a.self_pick) {
    if (!a.thrower || !winds.includes(a.thrower)) return { ok: false, error: "Pick who threw the winning tile." };
    if (a.thrower === a.winner) return { ok: false, error: "The winner can't also be the thrower." };
  }
  return { ok: true };
}

/** Points per wind. Every seated wind gets an entry (0 if nothing happened to them). */
export function scoreGame(a: GameAnswers, winds: Wind[], r: ScoringRules): Record<Wind, number> {
  const pts = Object.fromEntries(winds.map((w) => [w, 0])) as Record<Wind, number>;
  if (a.outcome === "wall") {
    for (const w of winds) pts[w] = r.wall_game_points;
    return pts;
  }
  pts[a.winner] = a.hand_value + (a.self_pick ? r.self_pick_bonus : 0) + (a.jokerless === "yes" ? r.jokerless_bonus : 0);
  if (!a.self_pick && a.thrower) pts[a.thrower] = -(a.high_exposures ? r.throw_penalty_high : r.throw_penalty_low);
  return pts;
}

/** Copies who is sitting where (and who each seat scores for) from a round's tables. */
export function seatsFromTable(layout: Layout, credited: Record<string, string>, table: number): Omit<GameSeat, "points">[] {
  const t = layout.find((x) => x.table === table);
  if (!t) return [];
  return WINDS.filter((w) => t.seats[w]).map((w) => ({
    wind: w, played_by: t.seats[w]!, credited: credited[`${table}${w}`] ?? t.seats[w]!,
  }));
}

export function withPoints(seats: Omit<GameSeat, "points">[], a: GameAnswers, r: ScoringRules): GameSeat[] {
  const pts = scoreGame(a, seats.map((s) => s.wind), r);
  return seats.map((s) => ({ ...s, points: pts[s.wind] ?? 0 }));
}

/** Next game number at a table, or an error once the table has played its games. */
export function nextGameNumber(games: Pick<Game, "table" | "game_number" | "status">[], table: number, r: ScoringRules): number | null {
  const used = games.filter((g) => g.table === table).map((g) => g.game_number);
  for (let n = 1; n <= r.max_games; n++) if (!used.includes(n)) return n;
  return null;
}

/** "Game 2 of 4" at a table: the game being played now (null once every game is entered). */
export function gameCounter(games: Pick<Game, "table" | "game_number" | "status">[], table: number, r: RoundRules) {
  return { current: nextGameNumber(games, table, r), total: r.max_games, untilTime: !!r.until_time };
}

/** True if this person sits at this table. Any of them can enter a game if East can't. */
export const seatedAt = (layout: Layout, table: number, memberId: string) =>
  !!layout.find((t) => t.table === table && WINDS.some((w) => t.seats[w] === memberId));

// ---------- Confirmations ----------
export type Confirmation = { member: string; action: "confirm" | "flag"; note?: string };

/** Everyone at the table except the person who entered it. */
export const confirmersFor = (g: Pick<Game, "seats">, enteredBy: string) =>
  g.seats.map((s) => s.played_by).filter((id) => id !== enteredBy);

/** New status after a tablemate confirms or flags a submitted game. */
export function afterConfirmation(g: Pick<Game, "seats" | "status">, enteredBy: string, all: Confirmation[]): GameStatus {
  if (g.status !== "submitted") return g.status;
  if (all.some((c) => c.action === "flag")) return "review";
  const done = new Set(all.filter((c) => c.action === "confirm").map((c) => c.member));
  return confirmersFor(g, enteredBy).every((id) => done.has(id)) ? "confirmed" : "submitted";
}

// ---------- Admin corrections ----------
export type Correction = {
  reason: string;
  answers?: GameAnswers;
  /** Move the game to another table in the same round (the seats are re-read from that table). */
  table?: number;
  /** Change who actually played a seat. */
  playedBy?: Partial<Record<Wind, string>>;
  status?: "confirmed" | "voided";
};

export type CorrectionContext = {
  rules: ScoringRules;
  /** The round's tables as they were when this game was played. */
  layout: Layout;
  credited: Record<string, string>;
  /** Other games in the same round (to find a free game number when moving). */
  roundGames: Pick<Game, "id" | "table" | "game_number" | "status">[];
  /** Registered players in this league. A sub who plays a seat scores for the seat's player. */
  registered: Set<string>;
};

export type AuditEntry = { action: string; reason: string; before: Game; after: Game };
export type CorrectionResult = { ok: true; game: Game; audit: AuditEntry } | { ok: false; error: string };

/**
 * Applies an Admin correction. Works for any game: this session's, an earlier round,
 * or a closed session. A reason is required and the audit entry keeps before and after.
 */
export function correctGame(before: Game, c: Correction, ctx: CorrectionContext): CorrectionResult {
  const reason = c.reason.trim();
  if (!reason) return { ok: false, error: "A reason is required for every Admin change." };
  const actions: string[] = [];
  let seats: Omit<GameSeat, "points">[] = before.seats.map(({ points: _p, ...s }) => s);
  let table = before.table, game_number = before.game_number;

  if (c.table !== undefined && c.table !== before.table) {
    const moved = seatsFromTable(ctx.layout, ctx.credited, c.table);
    if (!moved.length) return { ok: false, error: `There is no Table ${c.table} in this round.` };
    const free = nextGameNumber(ctx.roundGames.filter((g) => g.id !== before.id), c.table, { ...ctx.rules, max_games: 99 })!;
    seats = moved; table = c.table; game_number = free;
    actions.push("moved_table");
  }

  if (c.playedBy) {
    for (const [wind, id] of Object.entries(c.playedBy) as [Wind, string][]) {
      const s = seats.find((x) => x.wind === wind);
      if (!s) return { ok: false, error: `Nobody sits ${wind} at this table.` };
      if (!id || id === s.played_by) continue;
      if (seats.some((x) => x.wind !== wind && x.played_by === id)) return { ok: false, error: "That person is already in another seat in this game." };
      // A registered player gets their own score; a sub keeps scoring for the seat's player.
      s.credited = ctx.registered.has(id) ? id : s.credited;
      s.played_by = id;
      actions.push("changed_player");
    }
  }

  const answers = c.answers ?? before.answers;
  const winds = seats.map((s) => s.wind);
  const valid = checkAnswers(answers, winds);
  if (!valid.ok) return valid;
  if (c.answers && JSON.stringify(c.answers) !== JSON.stringify(before.answers)) actions.push("changed_score");

  const status = c.status ?? "confirmed";
  if (status !== before.status) actions.push(status === "voided" ? "voided" : "set_confirmed");

  const after: Game = { ...before, table, game_number, status, answers, seats: withPoints(seats, answers, ctx.rules) };
  return { ok: true, game: after, audit: { action: actions.join(",") || "kept_score", reason, before, after } };
}

/** Points per credited player from confirmed games (voided and unconfirmed games don't count). */
export function totalsByPlayer(games: Game[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const g of games) {
    if (g.status !== "confirmed") continue;
    for (const s of g.seats) out.set(s.credited, (out.get(s.credited) ?? 0) + s.points);
  }
  return out;
}

// ---------- Round control ----------
export type TableState = "playing" | "waiting" | "review" | "disputed" | "done";

/** One table's state this round. Worst problem wins, so the Admin sees it first. */
export function tableState(games: Pick<Game, "status">[], allPlayed: boolean, called: boolean): TableState {
  if (games.some((g) => g.status === "disputed")) return "disputed";
  if (games.some((g) => g.status === "review")) return "review";
  if (games.some((g) => g.status === "submitted")) return "waiting";
  return allPlayed || called ? "done" : "playing";
}

/** The five states on Round control's table cards (the prototype's legend). */
export const TILE_STATES = ["done", "playing", "waiting", "with_you", "not_started"] as const;
export type TileState = (typeof TILE_STATES)[number];

/**
 * Round control card state. Disputes are "with you" (Admin); a submitted game or one East
 * is checking is "waiting for table review"; nothing played and the round not started yet
 * is "not started".
 */
export function tileState(games: Pick<Game, "status">[], allPlayed: boolean, called: boolean, started: boolean): TileState {
  const s = tableState(games, allPlayed, called);
  if (s === "disputed") return "with_you";
  if (s === "waiting" || s === "review") return "waiting";
  if (s === "playing" && !started && games.length === 0) return "not_started";
  return s;
}
