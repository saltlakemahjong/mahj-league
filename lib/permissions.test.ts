// Batch D2: Team member permissions.
// 1. The permission list itself (who can do what).
// 2. The server decision every action uses (actionGate): a Team member is refused each CANNOT action.
// 3. The action and page files really call that check, with the permission we expect, so a Team
//    member going straight to the server (not through a button) is refused too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { actionGate, ALL_PERMISSIONS, auditRoleOf, can, canManageLogin, staffRoleOf, type Permission } from "./permissions.ts";

const ROOT = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const team = { role: "team" as const, viewAs: false, locked: false };
const admin = { role: "admin" as const, viewAs: false, locked: false };
const owner = { role: "owner" as const, viewAs: false, locked: false };

const TEAM_CAN: Permission[] = [
  "checkIn", "tables", "roundControl", "subRequests", "scoreCorrections", "tvDisplay", "openSession",
  "viewLeagues", "viewRoster", "editPlayers", "exportCsv", "viewQr",
];
const TEAM_CANNOT: Permission[] = [
  "clubSettings", "branding", "viewPlan", "deletePlayers", "importCsv", "editLeagues", "resetTvLink", "manageTeam", "manageAdmins",
];

test("every permission is listed as either a Team member CAN or CANNOT", () => {
  assert.deepEqual([...TEAM_CAN, ...TEAM_CANNOT].sort(), [...ALL_PERMISSIONS].sort());
});

test("Team member CAN run a session", () => {
  for (const p of TEAM_CAN) assert.equal(can("team", p), true, p);
});

test("Team member CANNOT change club settings, branding, plan, leagues, logins; delete players; import CSV", () => {
  for (const p of TEAM_CANNOT) assert.equal(can("team", p), false, p);
});

test("Admins can do everything except add or remove Admins; the Owner can do everything", () => {
  for (const p of ALL_PERMISSIONS) {
    assert.equal(can("admin", p), p !== "manageAdmins", p);
    assert.equal(can("owner", p), true, p);
  }
});

test("Only the Owner adds or removes Admins; Admins add or remove Team members; Team members neither", () => {
  assert.equal(canManageLogin("owner", "admin"), true);
  assert.equal(canManageLogin("owner", "team"), true);
  assert.equal(canManageLogin("admin", "admin"), false);
  assert.equal(canManageLogin("admin", "team"), true);
  assert.equal(canManageLogin("team", "admin"), false);
  assert.equal(canManageLogin("team", "team"), false);
  assert.equal(canManageLogin(null, "team"), false);
});

test("console role comes from the role list; Players and Subs can't sign in to the console", () => {
  assert.equal(staffRoleOf(["owner", "admin"]), "owner");
  assert.equal(staffRoleOf(["admin", "player"]), "admin");
  assert.equal(staffRoleOf(["team", "player"]), "team");
  assert.equal(staffRoleOf(["player", "sub"]), null);
  assert.equal(staffRoleOf([]), null);
});

test("audit log records Team member changes as 'team', Owner and Admin as 'admin'", () => {
  assert.equal(auditRoleOf("team"), "team");
  assert.equal(auditRoleOf("admin"), "admin");
  assert.equal(auditRoleOf("owner"), "admin");
});

test("server check: order of refusals (sign in, View as club, locked, not allowed)", () => {
  assert.equal(actionGate(null, "checkIn"), "signin");
  assert.equal(actionGate({ ...owner, viewAs: true }, "checkIn"), "readonly");
  assert.equal(actionGate({ ...team, locked: true }, "checkIn"), "locked");
  assert.equal(actionGate(team, "branding"), "notallowed");
  assert.equal(actionGate(team, "checkIn"), "ok");
});

// ---------- Every server action, as the server sees it ----------
const ACTION_FILES = [
  "app/admin/actions.ts", "app/admin/league-actions.ts", "app/admin/score-actions.ts", "app/admin/sub-actions.ts",
  "app/admin/timer-actions.ts", "app/admin/tv-actions.ts", "app/admin/settings-actions.ts",
];
// Sign in and out are the only actions that don't need a signed-in console user.
const OPEN = new Set(["adminSignIn", "adminSignOut"]);

/** Each exported server action and the permission its first check asks for. */
function actionPermissions(): Map<string, Permission> {
  const out = new Map<string, Permission>();
  for (const file of ACTION_FILES) {
    const src = read(file);
    const parts = src.split(/^export async function /m).slice(1);
    for (const part of parts) {
      const name = part.match(/^(\w+)/)![1];
      if (OPEN.has(name)) continue;
      const m = part.match(/requireCan(?:For)?\((?:form, )?"(\w+)"\)/);
      assert.ok(m, `${file}: ${name} must start with requireCan("...") so the server checks permission`);
      assert.ok(ALL_PERMISSIONS.includes(m![1] as Permission), `${file}: ${name} uses unknown permission ${m![1]}`);
      out.set(name, m![1] as Permission);
    }
  }
  return out;
}

test("every Admin console server action checks a permission on the server", () => {
  const perms = actionPermissions();
  assert.ok(perms.size >= 40, `found only ${perms.size} actions`);
});

/** The Team member CANNOT list from Batch D2, as the server actions that do each thing. */
const CANNOT_ACTIONS: Record<string, string[]> = {
  "Club settings": ["saveDetailsAction"],
  "Branding": ["saveBrandingAction"],
  "Add or remove Admins or Team members": ["addAdminAction", "removeAdminAction"],
  "Delete players": ["removePlayer"],
  "Import CSV": ["previewImport", "matchImportColumns", "applyImport", "cancelImport"],
  "Create or edit leagues and seasons": [
    "createLeagueAction", "createSeasonAction", "saveSeasonAction", "removeLeagueAction", "openSessionAction",
    "saveLeagueSessionPlaceAction", "changeSessionDateAction", "skipSessionDateAction",
  ],
  "Reset the TV link": ["resetTvLinkAction"],
};

for (const [what, names] of Object.entries(CANNOT_ACTIONS)) {
  test(`Team member is refused on the server: ${what}`, () => {
    const perms = actionPermissions();
    for (const name of names) {
      const p = perms.get(name);
      assert.ok(p, `no server action called ${name}`);
      assert.equal(actionGate(team, p!), "notallowed", `${name} (${p}) should refuse a Team member`);
      assert.equal(actionGate(admin, p!), "ok", `${name} (${p}) should still work for an Admin`);
    }
  });
}

/** The Team member CAN list, as server actions. */
const CAN_ACTIONS = [
  "adminAttendance", "adminUndo", "walkInAction", "checkInFromRoster", "openCheckInAction",
  "buildRoundAction", "publishRoundAction", "seatEditAction", "allowThreePlayerAction", "setSessionRoundsAction",
  "timerAction", "approveRequestAction", "declineRequestAction", "bookSubAction", "cancelBookingAction", "adminAvailabilityAction",
  "correctGameAction", "adminConfirmAction", "adminEnterGameAction", "addPlayer", "savePlayer", "resetPin",
];

test("Team member is allowed every session-running action on the server", () => {
  const perms = actionPermissions();
  for (const name of CAN_ACTIONS) assert.equal(actionGate(team, perms.get(name)!), "ok", name);
  // Every action is in exactly one list, so nothing new slips through untested.
  const listed = new Set([...Object.values(CANNOT_ACTIONS).flat(), ...CAN_ACTIONS]);
  assert.deepEqual([...perms.keys()].filter((n) => !listed.has(n)), []);
});

test("adding an Admin also checks the Owner-only rule on the server", () => {
  const src = read("app/admin/settings-actions.ts");
  assert.match(src, /canManageLogin\(myRole, role\)/);
  assert.match(read("lib/db-club.ts"), /canManageLogin\(by\.role/);
});

// ---------- Pages ----------
function pageFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pageFiles(join(dir, e.name)) : e.name === "page.tsx" ? [join(dir, e.name)] : []);
}

test("Admin console pages Team members can't use refuse them on the server", () => {
  const blocked: Record<string, Permission> = {
    "app/admin/(console)/settings/page.tsx": "clubSettings",
    "app/admin/(console)/import/[id]/page.tsx": "importCsv",
    "app/admin/(console)/leagues/[id]/seasons/new/page.tsx": "editLeagues",
  };
  for (const [file, p] of Object.entries(blocked)) {
    assert.match(read(file), new RegExp(`requirePage\\("${p}"\\)`), file);
    assert.equal(can("team", p), false, file);
  }
  // No console page skips the check (the home page only redirects).
  for (const file of pageFiles("app/admin/(console)")) {
    if (file.endsWith("(console)/page.tsx")) continue;
    assert.match(read(file), /requirePage\("\w+"\)/, `${file} must call requirePage`);
  }
});

test("the menu hides what Team members can't use", () => {
  const nav = read("app/admin/(console)/nav.tsx");
  assert.match(nav, /need: "clubSettings"/);
  assert.match(nav, /CLUB\.filter\(\(i\) => can\(role, i\.need\)\)/);
});
