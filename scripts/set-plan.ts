// Sets a club's plan. A stand-in for the Platform Owner console (Piece D).
//
//   node scripts/set-plan.ts <club-address> unlimited
//   node scripts/set-plan.ts <club-address> season_pass <access-ends-on YYYY-MM-DD>
//   node scripts/set-plan.ts <club-address> lock      (pause any plan)
//   node scripts/set-plan.ts <club-address> unlock
//
// Example: node scripts/set-plan.ts test-club season_pass 2027-03-31

import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const [slug, what, ends] = process.argv.slice(2);
const patch: Record<string, unknown> =
  what === "unlimited" ? { plan: "unlimited", access_ends_on: null }
  : what === "season_pass" && /^\d{4}-\d{2}-\d{2}$/.test(ends ?? "") ? { plan: "season_pass", access_ends_on: ends }
  : what === "lock" ? { plan_status: "locked" }
  : what === "unlock" ? { plan_status: "active" }
  : null!;

if (!slug || !patch) {
  console.error("Usage: node scripts/set-plan.ts <club-address> unlimited | season_pass YYYY-MM-DD | lock | unlock");
  process.exit(1);
}

const { data, error } = await db.from("organizations").update({ ...patch, plan_updated_at: new Date().toISOString() })
  .eq("slug", slug).select("name,plan,plan_status,access_ends_on");
if (error) { console.error(error.message); process.exit(1); }
if (!data?.length) { console.error(`No club with the address "${slug}".`); process.exit(1); }
console.log(data[0]);
