"use server";

// Admin round timer: start, pause, resume, +5 min, call time, undo.
// The server's clock is used for every timestamp.
import { redirect } from "next/navigation";
import {
  getLeagueSession, listRounds, openNextLeagueSession, roundsFor, saveRoundTimer, setSessionStatus, unopenLeagueSession,
} from "@/lib/db-league";
import { L } from "@/lib/labels";
import { requireCan } from "@/lib/auth";
import { applyTimer, type TimerAction } from "@/lib/timer";
import { fullName, loadCurrentLeagueSession, roundWarnings } from "@/lib/current-session";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ACTIONS: TimerAction[] = ["start", "pause", "resume", "add", "call", "undo_call"];

export async function timerAction(form: FormData) {
  const admin = await requireCan("roundControl"); // signed in, club not locked
  const { org } = admin;
  const leagueSession = await getLeagueSession(org.id, str(form, "session"));
  if (!leagueSession) redirect("/admin/leagues");
  const round = (await listRounds(org.id, leagueSession.id)).find((r) => r.id === str(form, "round_id"));
  const back = `/admin/sessions/${leagueSession.id}/live?round=${round?.number ?? 1}`;
  const action = str(form, "action") as TimerAction;
  if (!round || !ACTIONS.includes(action)) redirect(back);

  // Start is blocked while anyone seated hasn't checked in (handoff stress test 2).
  if (action === "start") {
    const t = await loadCurrentLeagueSession(org.id, leagueSession.id);
    const absent = t ? roundWarnings(t, round).absent : [];
    if (absent.length) redirect(`${back}&error=${encodeURIComponent(`${L.timer.absentBlock} ${absent.map((id) => fullName(t!.byId.get(id))).join(", ")}. ${L.timer.absentFix}`)}`);
    const threes = t ? roundWarnings(t, round).threeTables : [];
    if (threes.length) redirect(`${back}&error=${encodeURIComponent(L.seating.threePlayer.block(threes))}`);
  }

  const r = applyTimer(round.timer, action, Date.now());
  if (!r.ok) redirect(`${back}&error=${encodeURIComponent(r.error)}`);

  const isLast = round.number >= roundsFor(leagueSession);
  let msg = "";
  try {
    if (action === "call" && isLast && leagueSession.status !== "closed") {
      // Last round: save (close) this session and open the season's next planned session.
      const next = await openNextLeagueSession(org.id, leagueSession);
      await saveRoundTimer(org.id, round.id, r.state, next?.id ?? null);
      await setSessionStatus(org.id, leagueSession.id, "closed");
      msg = next ? L.timer.closedNext(next.number) : L.timer.closedLast;
    } else if (action === "undo_call" && (round.opened_session_id || leagueSession.status === "closed")) {
      // Put the next session back to planned (left open if someone already checked in to it).
      if (round.opened_session_id) await unopenLeagueSession(org.id, round.opened_session_id);
      await saveRoundTimer(org.id, round.id, r.state, null);
      await setSessionStatus(org.id, leagueSession.id, "live");
      msg = L.timer.undone;
    } else {
      await saveRoundTimer(org.id, round.id, r.state);
      if (action === "undo_call") msg = L.timer.undone;
    }
  } catch (e) {
    redirect(`${back}&error=${encodeURIComponent(e instanceof Error ? e.message : "Try again.")}`);
  }
  redirect(msg ? `${back}&done=${encodeURIComponent(msg)}` : back);
}
