"use server";

// Admin round timer: start, pause, resume, +5 min, call time, undo.
// The server's clock is used for every timestamp.
import { redirect } from "next/navigation";
import {
  getSession, listRounds, openNextNight, saveRoundTimer, setSessionStatus, unopenNight,
} from "@/lib/db-league";
import { L } from "@/lib/labels";
import { requireOpenAdmin } from "@/lib/session";
import { applyTimer, type TimerAction } from "@/lib/timer";
import { fullName, loadTonight, roundWarnings } from "@/lib/tonight";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ACTIONS: TimerAction[] = ["start", "pause", "resume", "add", "call", "undo_call"];

export async function timerAction(form: FormData) {
  const admin = await requireOpenAdmin(); // signed in, club not locked
  const { org } = admin;
  const session = await getSession(org.id, str(form, "session"));
  if (!session) redirect("/admin/leagues");
  const round = (await listRounds(org.id, session.id)).find((r) => r.id === str(form, "round_id"));
  const back = `/admin/sessions/${session.id}/live?round=${round?.number ?? 1}`;
  const action = str(form, "action") as TimerAction;
  if (!round || !ACTIONS.includes(action)) redirect(back);

  // Start is blocked while anyone seated hasn't checked in (handoff stress test 2).
  if (action === "start") {
    const t = await loadTonight(org.id, session.id);
    const absent = t ? roundWarnings(t, round).absent : [];
    if (absent.length) redirect(`${back}&error=${encodeURIComponent(`${L.timer.absentBlock} ${absent.map((id) => fullName(t!.byId.get(id))).join(", ")}. ${L.timer.absentFix}`)}`);
  }

  const r = applyTimer(round.timer, action, Date.now());
  if (!r.ok) redirect(`${back}&error=${encodeURIComponent(r.error)}`);

  const isLast = round.number >= session.season.rounds_per_session;
  let msg = "";
  try {
    if (action === "call" && isLast && session.status !== "closed") {
      // Last round: save (close) this night and open the season's next planned night.
      const next = await openNextNight(org.id, session);
      await saveRoundTimer(org.id, round.id, r.state, next?.id ?? null);
      await setSessionStatus(org.id, session.id, "closed");
      msg = next ? L.timer.closedNext(next.number) : L.timer.closedLast;
    } else if (action === "undo_call" && (round.opened_session_id || session.status === "closed")) {
      // Put the next night back to planned (left open if someone already checked in to it).
      if (round.opened_session_id) await unopenNight(org.id, round.opened_session_id);
      await saveRoundTimer(org.id, round.id, r.state, null);
      await setSessionStatus(org.id, session.id, "live");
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
