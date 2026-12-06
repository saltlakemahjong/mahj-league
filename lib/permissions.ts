// Who can do what in the Admin console. The ONE list used by the menu, the pages and
// every server action (lib/auth.ts requireCan). The database rules in
// supabase/migrations/0014_team_permissions.sql follow the same list.
// No server-only import: tests read this file directly.

/** People who sign in to the Admin console with email + password. Owner is the club's main Admin. */
export type StaffRole = "owner" | "admin" | "team";

export type Permission =
  // Running a session: Team members can do these.
  | "checkIn"          // check in, late / out / no-show, undo, walk-ins
  | "tables"           // build, post and edit tables and seats, 3-player table for this session, rounds for this session
  | "roundControl"     // round timer, call time, save the session
  | "subRequests"      // approve, decline and book subs, sub availability
  | "scoreCorrections" // correct, confirm or enter a game (reason required, audit log)
  | "tvDisplay"        // open the TV display
  | "openSession"      // open check-in for a planned session
  | "viewLeagues"      // see leagues, seasons and session dates (read only)
  | "viewRoster"       // see the roster
  | "editPlayers"      // add and edit players, reset a player's PIN
  | "exportCsv"        // download standings CSV
  | "viewQr"           // see and print player sign-in QR codes and the TV link
  // Admins only.
  | "clubSettings"     // club name and contact email
  | "branding"
  | "viewPlan"         // see the plan, its notices and end dates
  | "deletePlayers"
  | "importCsv"
  | "editLeagues"      // create, edit, archive leagues and seasons; session dates, times, places; extra sessions
  | "resetTvLink"
  | "manageTeam"       // add or remove Team members
  // Owner only.
  | "manageAdmins";    // add or remove Admins

const TEAM: Permission[] = [
  "checkIn", "tables", "roundControl", "subRequests", "scoreCorrections", "tvDisplay", "openSession",
  "viewLeagues", "viewRoster", "editPlayers", "exportCsv", "viewQr",
];
const ADMIN: Permission[] = [
  ...TEAM, "clubSettings", "branding", "viewPlan", "deletePlayers", "importCsv", "editLeagues", "resetTvLink", "manageTeam",
];
const OWNER: Permission[] = [...ADMIN, "manageAdmins"];

const BY_ROLE: Record<StaffRole, ReadonlySet<Permission>> = {
  team: new Set(TEAM), admin: new Set(ADMIN), owner: new Set(OWNER),
};

/** Every permission, for tests and docs. */
export const ALL_PERMISSIONS: readonly Permission[] = OWNER;

export function can(role: StaffRole | null | undefined, p: Permission): boolean {
  return !!role && BY_ROLE[role].has(p);
}

/** The highest console role in a member's role list, or null (Players and Subs can't sign in here). */
export function staffRoleOf(roles: readonly string[]): StaffRole | null {
  if (roles.includes("owner")) return "owner";
  if (roles.includes("admin")) return "admin";
  if (roles.includes("team")) return "team";
  return null;
}

/** Who can add or remove a login of this kind: Admins only by the Owner, Team members by any Admin. */
export function canManageLogin(by: StaffRole | null | undefined, target: "admin" | "team"): boolean {
  return can(by, target === "admin" ? "manageAdmins" : "manageTeam");
}

/** Which kind of login someone has, for the Owner/Admin rules above. The Owner counts as an Admin. */
export const loginKindOf = (roles: readonly string[]): "admin" | "team" =>
  roles.includes("owner") || roles.includes("admin") ? "admin" : "team";

/**
 * Can this person set a new password for that login on Club settings? Same rule as adding or removing
 * them (Owner: Admins and Team members; Admin: Team members), and never their own password.
 */
export function canResetPasswordOf(by: { memberId: string; role: StaffRole | null | undefined }, target: { id: string; roles: readonly string[] }): boolean {
  return by.memberId !== target.id && canManageLogin(by.role, loginKindOf(target.roles));
}

/** How an Admin-console change is recorded in the audit log. */
export const auditRoleOf = (role: StaffRole): "admin" | "team" => (role === "team" ? "team" : "admin");

/**
 * The decision behind every server action (lib/auth.ts requireCan), kept here so tests can check it:
 * not signed in, View as club (read-only), club locked, not allowed, or ok.
 */
export function actionGate(
  who: { role: StaffRole; viewAs: boolean; locked: boolean } | null, p: Permission,
): "ok" | "signin" | "readonly" | "locked" | "notallowed" {
  if (!who) return "signin";
  if (who.viewAs) return "readonly";
  if (who.locked) return "locked";
  return can(who.role, p) ? "ok" : "notallowed";
}
