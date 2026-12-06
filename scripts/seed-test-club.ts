// Creates a TEST club for trying the app: 2 leagues running at the same time,
// each with its own season and settings, a shared club roster and sub pool.
//
// Run:  node scripts/seed-test-club.ts
// It refuses to run twice (the club's web address "test-club" must be free).
// The test Admin's login is written to .data/test-club-login.txt (never uploaded to GitHub).
//
// Until the Platform Owner console exists (Piece D), this script is how a second club is made.

import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { leagueSessionDates, defaultSettings, type SeasonSettings } from "../lib/season-plan.ts";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const SLUG = "test-club";
const FIRST = ["Ada", "Bea", "Cora", "Dot", "Edie", "Fay", "Gail", "Hope", "Iris", "June", "Kit", "Lou", "Mae", "Nell", "Opal",
  "Pearl", "Quinn", "Rose", "Sue", "Tess", "Uma", "Vera", "Wren", "Xena", "Yara", "Zoe", "Anne", "Beth", "Cleo", "Dina",
  "Ella", "Flo", "Gwen", "Hazel", "Ivy", "Jill", "Kay", "Lena", "Mia", "Nora", "Olive", "Polly", "Ruth", "Sara", "Tina"];
const LAST = ["Adams", "Baker", "Clark", "Diaz", "Evans", "Ford", "Gray", "Hill", "Irwin", "Jones", "King", "Lane", "Moore",
  "Nash", "Owens", "Park", "Quill", "Reed", "Stone", "Turner", "Upton", "Vance", "Wells", "Young", "Zane"];

async function main() {
  const exists = must(await db.from("organizations").select("id").eq("slug", SLUG).maybeSingle(), "check");
  if (exists) throw new Error(`A club with the address "${SLUG}" already exists. Nothing was changed.`);

  // ---- Club, theme (deliberately different from SLMC), Admin login ----
  const org = must(await db.from("organizations").insert({
    name: "Test Club", slug: SLUG, timezone: "America/Denver", season_ends_on: "2027-06-30",
  }).select().single(), "club") as { id: string };
  must(await db.from("org_themes").insert({
    organization_id: org.id, primary: "#2B5C8A", secondary: "#B5651D", accent: "#16324F", background: "#F4F7FA",
    text: "#16324F", alert: "#A61B1B", heading_font: "Inter", body_font: "Inter", logo_url: null, header_style: "plain",
  }), "theme");

  const email = "test-admin@example.test";
  const password = randomBytes(9).toString("base64url");
  const { data: created, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !created.user) throw new Error(`Admin login: ${error?.message}`);
  const admin = must(await db.from("members").insert({
    organization_id: org.id, first_name: "Test", last_name: "Admin", email, auth_user_id: created.user.id,
  }).select("id").single(), "admin") as { id: string };
  must(await db.from("member_roles").insert([
    { organization_id: org.id, member_id: admin.id, role: "owner" },
    { organization_id: org.id, member_id: admin.id, role: "admin" },
  ]), "admin roles");

  // ---- Roster: 45 players + 3 subs, all club-wide ----
  const people = FIRST.map((f, i) => ({ organization_id: org.id, first_name: f, last_name: LAST[i % LAST.length] }));
  const subs = [["Sam", "Subwell"], ["Sid", "Standby"], ["Sky", "Spare"]].map(([f, l]) => ({ organization_id: org.id, first_name: f, last_name: l }));
  const players = must(await db.from("members").insert(people).select("id"), "players") as { id: string }[];
  const subRows = must(await db.from("members").insert(subs).select("id"), "subs") as { id: string }[];
  must(await db.from("member_roles").insert([
    ...players.map((p) => ({ organization_id: org.id, member_id: p.id, role: "player" })),
    ...subRows.map((p) => ({ organization_id: org.id, member_id: p.id, role: "sub" })),
  ]), "roles");

  // Monday: players 1-37. Wednesday: players 30-45 (8 people play in both leagues).
  const monday = players.slice(0, 37).map((p) => p.id);
  const wednesday = players.slice(29, 45).map((p) => p.id);

  async function league(name: string, seasonName: string, settings: SeasonSettings, ids: string[]) {
    const ev = must(await db.from("events").insert({ organization_id: org.id, name }).select("id").single(), name) as { id: string };
    const season = must(await db.from("seasons").insert({
      organization_id: org.id, event_id: ev.id, number: 1, name: seasonName, ...settings,
    }).select("id").single(), `${name} season`) as { id: string };
    const leagueSessions = leagueSessionDates(settings.start_date, settings.frequency, settings.nights_count).map((date, i) => ({
      organization_id: org.id, event_id: ev.id, season_id: season.id, number: i + 1, date,
      status: i === 0 ? "check_in" : "scheduled", // Session 1 is open now
    }));
    const rows = must(await db.from("sessions").insert(leagueSessions).select("id,number"), `${name} sessions`) as { id: string; number: number }[];
    must(await db.from("season_registrations").insert(ids.map((member_id) => ({ organization_id: org.id, season_id: season.id, member_id }))), `${name} players`);
    return { leagueSession1: rows.find((r) => r.number === 1)!.id, season: season.id };
  }

  const mon = await league("Monday Test League", "Winter 2027",
    { ...defaultSettings("2027-01-04"), nights_count: 10 }, monday);
  const wed = await league("Wednesday Test League", "Winter 2027",
    { ...defaultSettings("2027-01-06"), frequency: "every_2_weeks", nights_count: 6, round_minutes: 75,
      seating_method: "ranked", scoring: { ...defaultSettings("").scoring, jokerless_bonus: 20 } }, wednesday);

  // ---- Check-in for Session 1 ----
  // Monday: 35 here, 2 no-shows (players 36 and 37). Wednesday: all 16 here.
  const at = (session_id: string, member_id: string, status: string, i: number) => ({
    organization_id: org.id, session_id, member_id, status, updated_via: "admin", updated_by: admin.id,
    checked_in_at: status === "here" ? new Date(Date.now() - (60 - i) * 1000).toISOString() : null,
  });
  must(await db.from("attendance").insert([
    ...monday.map((id, i) => at(mon.leagueSession1, id, i < 35 ? "here" : "no_show", i)),
    ...wednesday.map((id, i) => at(wed.leagueSession1, id, "here", i)),
  ]), "check-in");

  mkdirSync(".data", { recursive: true });
  writeFileSync(".data/test-club-login.txt",
    `Test Club Admin login (test data only)\nEmail: ${email}\nPassword: ${password}\n`);
  console.log(JSON.stringify({ org: org.id, monday: mon, wednesday: wed }, null, 2));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
