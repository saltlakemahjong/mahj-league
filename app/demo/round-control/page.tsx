// Round control's table grid + "Needs you" list, with made-up names and no database.
// Development only: hidden in production.
import { notFound } from "next/navigation";
import { RoundStatusView } from "@/app/admin/(console)/sessions/[id]/live/round-status";
import type { GameRow } from "@/lib/db-games";
import { NMJL_DEFAULT, type GameStatus } from "@/lib/games";
import type { Layout, Wind } from "@/lib/seating";
import { ThemeStyle } from "@/lib/theme";

const first = ["Ann", "Bea", "Cara", "Dot", "Eve", "Fran", "Gail", "Hope", "Iris", "June", "Kit", "Lou", "Mae", "Nell", "Opal", "Pearl", "Rose", "Sue", "Tess", "Vera", "Wren", "Zoe", "Joan", "Priya"];
const names = new Map(first.map((n, i) => [`p${i}`, `${n} ${"ABCDEFGHJKLMNPRSTW"[i % 18]}.`]));
const W: Wind[] = ["E", "S", "W", "N"];
const layout = [0, 1, 2, 3, 4, 5].map((t) => ({ table: t + 1, seats: Object.fromEntries(W.map((w, i) => [w, `p${t * 4 + i}`])) })) as Layout;

let n = 0;
const game = (table: number, game_number: number, status: GameStatus, extra: Partial<GameRow> = {}): GameRow => ({
  id: `g${n++}`, round_id: "r2", table_id: `t${table}`, round_number: 2, table, game_number, status,
  answers: { outcome: "mahjong", winner: "S", hand_value: 30, self_pick: false, jokerless: "no", thrower: "W", high_exposures: false },
  seats: W.map((w, i) => ({ wind: w, credited: `p${(table - 1) * 4 + i}`, played_by: `p${(table - 1) * 4 + i}`, points: 0 })),
  submitted_by: `p${(table - 1) * 4}`, submitted_at: "", auto_confirm_at: null, confirmed_at: null,
  flagged_by: null, flag_note: null, confirmations: [], ...extra,
});
const games: GameRow[] = [
  game(1, 1, "confirmed"), game(1, 2, "confirmed"), game(1, 3, "confirmed"), game(1, 4, "confirmed"),   // Done
  game(2, 1, "confirmed"), game(2, 2, "submitted", { confirmations: [{ member: "p5", action: "confirm" }] }), // waiting
  game(3, 1, "confirmed"), game(3, 2, "confirmed"), game(3, 3, "disputed", { flagged_by: "p10", flag_note: "It was a self-pick, not a throw from West" }),
  game(4, 1, "confirmed"),                                                                                // in play
  game(5, 1, "confirmed"), game(5, 2, "review", { flagged_by: "p19", flag_note: "Wrong hand value" }),    // East checking
];
const requests = [{ id: "q1", member_id: "p22", from_round: 2, requested_sub_id: "p23" }];

export default function RoundControlDemo() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div style={{ padding: "24px 32px 60px", maxWidth: 1200, margin: "0 auto" }} className="stack">
      <ThemeStyle theme={null} />
      <h2 className="muted">Admin · Round control (sample session, Round 2)</h2>
      <RoundStatusView leagueSessionId="demo" games={games} requests={requests} rules={NMJL_DEFAULT}
        round={{ id: "r2", number: 2, layout }} names={names} called={false} />
    </div>
  );
}
