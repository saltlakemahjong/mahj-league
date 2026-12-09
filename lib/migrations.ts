// Which database migrations have been applied? (Platform Owner console: /platform/migrations)
//
// Migrations are pasted into the Supabase SQL editor by hand, so the app can't
// know from a log which ones ran. Instead it looks for one or two things each
// migration creates (a table, a column, a function or a role value) with
// read-only queries that return no rows.
//
// WHENEVER YOU ADD A MIGRATION to supabase/migrations/, add an entry to
// MIGRATION_CHECKS below (same file name, in order), checking something that
// migration creates. lib/migrations.test.ts fails until you do.
// Also update the migrations line in docs/database-design.md.

/** Something a migration creates. Every check is read-only. */
export type MigrationCheck =
  /** `select <column> from <table> limit 0`. Use "id" or any column to check a new table. */
  | { column: string; table: string }
  /** Calls a read-only function. Only list functions that change nothing. */
  | { fn: string; args: Record<string, unknown> }
  /** `select … from <table> where <column> = '<value>' limit 0`: fails if the role/type value doesn't exist. */
  | { table: string; column: string; enumValue: string };

const NO_ORG = "00000000-0000-0000-0000-000000000000";

export const MIGRATION_CHECKS: { file: string; checks: MigrationCheck[] }[] = [
  { file: "0001_people_and_sign_in.sql", checks: [{ table: "organizations", column: "id" }, { table: "roster_imports", column: "id" }] },
  { file: "0002_leagues_checkin_seating.sql", checks: [{ table: "events", column: "id" }, { table: "seats", column: "id" }] },
  { file: "0003_scores_confirmations_audit.sql", checks: [{ table: "events", column: "scoring" }, { table: "audit_log", column: "id" }] },
  { file: "0004_round_timer.sql", checks: [{ table: "events", column: "games_counted" }, { table: "rounds", column: "opened_session_id" }] },
  { file: "0005_seasons.sql", checks: [{ table: "seasons", column: "id" }, { table: "sessions", column: "season_id" }] },
  { file: "0006_club_settings.sql", checks: [{ table: "organizations", column: "contact_email" }] },
  { file: "0007_plans.sql", checks: [{ table: "organizations", column: "plan" }, { table: "organizations", column: "plan_updated_at" }] },
  { file: "0008_platform_owner.sql", checks: [{ table: "platform_owners", column: "id" }, { table: "platform_audit_log", column: "id" }] },
  { file: "0009_subs.sql", checks: [{ table: "sub_availability", column: "id" }, { table: "sub_assignments", column: "id" }] },
  { file: "0010_tv_link.sql", checks: [{ table: "organizations", column: "tv_token" }] },
  { file: "0011_night_time_location.sql", checks: [{ table: "seasons", column: "location" }, { table: "sessions", column: "location" }] },
  { file: "0012_tables_settings_dates.sql", checks: [{ table: "games", column: "table_id" }, { table: "sessions", column: "three_player_ok" }] },
  { file: "0013_team_role.sql", checks: [{ table: "member_roles", column: "role", enumValue: "team" }] },
  { file: "0014_team_permissions.sql", checks: [{ fn: "is_org_staff", args: { org: NO_ORG } }, { fn: "my_member_id", args: { org: NO_ORG } }] },
  { file: "0015_player_levels.sql", checks: [{ table: "player_levels", column: "id" }, { table: "members", column: "level_id" }, { table: "round_tables", column: "mixed" }] },
  { file: "0016_security_hardening.sql", checks: [{ table: "deleted_rows", column: "id" }, { table: "deleted_rows", column: "row_data" }] },
  { file: "0017_security_advisor.sql", checks: [{ fn: "security_check_version", args: {} }] },
];

/** Short text naming a check, shown on screen ("members.level_id", "is_org_staff()"). */
export function describeCheck(c: MigrationCheck): string {
  if ("fn" in c) return `${c.fn}()`;
  if ("enumValue" in c) return `${c.table}.${c.column} = '${c.enumValue}'`;
  return `${c.table}.${c.column}`;
}

/** Error codes that mean "that thing doesn't exist" (so the migration hasn't run). */
const MISSING_CODES = new Set([
  "42P01",    // table does not exist
  "42703",    // column does not exist
  "42883",    // function does not exist
  "22P02",    // invalid value for a type (e.g. role 'team' before 0013)
  "PGRST200", // relationship not found
  "PGRST202", // function not found
  "PGRST204", // column not found
  "PGRST205", // table not found
]);

export type CheckResult = { check: string; ok: boolean; missing: boolean; error?: string };
export type MigrationState = "applied" | "not_applied" | "partly" | "unknown";

/** Turns a query error (or none) into a result for one check. */
export function checkResult(check: MigrationCheck, error: { code?: string; message: string } | null): CheckResult {
  if (!error) return { check: describeCheck(check), ok: true, missing: false };
  const missing = MISSING_CODES.has(error.code ?? "");
  return { check: describeCheck(check), ok: false, missing, error: missing ? undefined : error.message };
}

/**
 * One migration's state from its checks: all found = applied, none found = not applied,
 * some found = partly (it stopped part way), any check that couldn't run = unknown.
 */
export function migrationState(results: CheckResult[]): MigrationState {
  if (results.length === 0 || results.some((r) => !r.ok && !r.missing)) return "unknown";
  const found = results.filter((r) => r.ok).length;
  return found === results.length ? "applied" : found === 0 ? "not_applied" : "partly";
}
