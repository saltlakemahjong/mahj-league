// Plans and access (CLAUDE.md "Plans and access"). No database here.
// Billing is manual for now: the Platform Owner turns plans on/off and sets end dates.
// When automatic checkout is added, it only needs to write the same organization fields
// (plan, plan_status, access_ends_on, billing_customer_id); everything below stays the same.

export type PlanId = "season_pass" | "unlimited";
export type PlanStatus = "active" | "locked";

/** What each plan allows. null = no limit. */
export const PLAN_LIMITS: Record<PlanId, { leagues: number | null; seasons: number | null; tournaments: number | null }> = {
  season_pass: { leagues: 1, seasons: 1, tournaments: 0 },
  unlimited: { leagues: null, seasons: null, tournaments: null },
};

/** Days a locked club's data is kept. It is never deleted automatically: the Platform Owner decides. */
export const KEEP_DAYS = 90;
/** Warnings before a Season Pass ends: a first notice at 60 days, a stronger one at 30. */
export const WARN_DAYS = [60, 30] as const;

export type OrgPlan = { plan?: PlanId | null; plan_status?: PlanStatus | null; access_ends_on?: string | null };

export type Access = {
  plan: PlanId;
  /** open: everything works. ending_soon: works, with a notice. locked: no viewing, no new sessions. */
  state: "open" | "ending_soon" | "locked";
  /** Why it's locked: the Season Pass ended, or the Platform Owner paused it. */
  reason: "ended" | "paused" | null;
  endsOn: string | null;
  /** Last day the data is kept (90 days after access ended). */
  keepUntil: string | null;
  /** True once keepUntil has passed: the data may now be deleted. */
  deletionDue: boolean;
  daysLeft: number | null;
  /** Which warning to show: the 60-day notice, the 30-day one, or none. */
  warning: 60 | 30 | null;
};

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The club's access on `today` (YYYY-MM-DD in the club's own time zone). */
export function accessFor(org: OrgPlan, today: string): Access {
  const plan: PlanId = org.plan === "season_pass" ? "season_pass" : "unlimited";
  const endsOn = plan === "season_pass" ? org.access_ends_on ?? null : null;
  const ended = endsOn !== null && today > endsOn;
  const paused = org.plan_status === "locked";
  // Data is kept 90 days after a Season Pass ends. (A pause has no deletion date.)
  const keepUntil = endsOn ? addDays(endsOn, KEEP_DAYS) : null;
  const daysLeft = endsOn && !ended ? daysBetween(today, endsOn) : null;
  const warning = ended || paused || daysLeft === null ? null : daysLeft <= WARN_DAYS[1] ? 30 : daysLeft <= WARN_DAYS[0] ? 60 : null;
  const state = ended || paused ? "locked" : warning ? "ending_soon" : "open";
  return {
    plan, state, reason: ended ? "ended" : paused ? "paused" : null,
    endsOn, keepUntil, deletionDue: ended && keepUntil !== null && today > keepUntil, daysLeft, warning,
  };
}

/** Can this club add one more league / season? Archived ones still count. */
export function canAdd(plan: PlanId, kind: "leagues" | "seasons" | "tournaments", have: number): boolean {
  const max = PLAN_LIMITS[plan][kind];
  return max === null || have < max;
}
