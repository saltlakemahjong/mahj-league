import type { SessionFull } from "@/lib/db-league";
import { fmtDate } from "@/lib/format";
import { L } from "@/lib/labels";

/** Under a night page's short title. While the night is open the night band already says
 *  which night this is, so this shows nothing. For a planned or closed night it names it. */
export function NightContext({ session }: { session: SessionFull }) {
  if (session.status === "check_in" || session.status === "live") return null;
  return (
    <p className="muted" style={{ margin: "4px 0 0" }}>
      {session.league.name} · {session.season.name} · {L.league.sessionName(session.number)} · {fmtDate(session.date)} · {L.league.status[session.status]}
    </p>
  );
}
