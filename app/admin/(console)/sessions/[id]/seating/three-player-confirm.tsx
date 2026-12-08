import Link from "next/link";
import { L } from "@/lib/labels";
import { allowThreePlayerAction } from "../../../../league-actions";

/**
 * Shown when 3-player tables are off for the season but this round has one.
 * The round can't start until the Admin adds subs (and regenerates) or chooses
 * "Use a 3-player table this session" (saved for this session only, written to the audit log).
 */
export function ThreePlayerConfirm({ leagueSessionId, round, tables, back }: {
  leagueSessionId: string; round: number; tables: number[]; back: "seating" | "live";
}) {
  const T = L.seating.threePlayer;
  return (
    <form action={allowThreePlayerAction} className="error stack" role="alert" style={{ gap: 8 }}>
      <input type="hidden" name="session" value={leagueSessionId} />
      <input type="hidden" name="round" value={round} />
      <input type="hidden" name="back" value={back} />
      <div>{T.block(tables)}</div>
      <div style={{ fontWeight: 600 }}>{T.fix(tables.length)}</div>
      <div className="row" style={{ gap: 8 }}>
        <Link className="btn small secondary" href={`/admin/subs?session=${leagueSessionId}`}>{T.addSubs}</Link>
        <button className="btn small">{T.use}</button>
      </div>
    </form>
  );
}
