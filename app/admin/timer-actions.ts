"use server";

// Admin round timer: start, pause, resume, +5 min, call time, undo.
// The server's clock is used for every timestamp.
import { redirect } from "next/navigation";
import {
  createSession, deleteEmptySession, getSession, listRounds, saveRoundTimer, setSessionStatus,
} from "@/lib/db-league";
import { L } from "@/lib/labels";
import { getAdmin } from "@/lib/session";
import { applyTimer, type TimerAction } from "@/lib/timer";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ACTIONS: TimerAction[] = ["start", "pause", "resume", "add", "call", "undo_call"];

const plusDays = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export async function timerAction(form: FormData) {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  const { org } = admin;
  const session = await getSession(org.id, str(form, "session"));
  if (!session) redirect("/admin/leagues");
  const round = (await listRounds(org.id, session.id)).find((r) => r.id === str(form, "round_id"));
  const back = `/admin/sessions/${session.id}/live?round=${round?.number ?? 1}`;
  const action = str(form, "action") as TimerAction;
  if (!round || !ACTIONS.includes(action)) redirect(back);

  const r = applyTimer(round.timer, action, Date.now());
  if (!r.ok) redirect(`${back}&error=${encodeURIComponent(r.error)}`);

  const isLast = round.number >= session.league.rounds_per_session;
  let msg = "";
  try {
    if (action === "call" && isLast && session.status !== "closed") {
      // Last round: save (close) this session and open the next one, a week later.
      const next = await createSession(org.id, session.event_id, plusDays(session.date, 7));
      await saveRoundTimer(org.id, round.id, r.state, next.id);
      await setSessionStatus(org.id, session.id, "closed");
      msg = L.timer.closedNext(next.number);
    } else if (action === "undo_call" && round.opened_session_id) {
      await deleteEmptySession(org.id, round.opened_session_id); // kept if someone already checked in to it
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
