import { test } from "node:test";
import assert from "node:assert/strict";
import { accessFor, canAdd } from "./plan.ts";

const pass = { plan: "season_pass" as const, plan_status: "active" as const, access_ends_on: "2027-03-31" };

test("Unlimited is always open and has no end date", () => {
  const a = accessFor({ plan: "unlimited", plan_status: "active" }, "2030-01-01");
  assert.equal(a.state, "open");
  assert.equal(a.endsOn, null);
  assert.equal(a.keepUntil, null);
});

test("Season Pass: open early, then a 60-day warning, then a 30-day warning", () => {
  assert.equal(accessFor(pass, "2027-01-15").state, "open");    // 75 days left
  assert.equal(accessFor(pass, "2027-01-15").warning, null);
  const sixty = accessFor(pass, "2027-01-30");                   // 60 days left
  assert.equal(sixty.state, "ending_soon");
  assert.equal(sixty.warning, 60);
  assert.equal(accessFor(pass, "2027-03-01").warning, 30);       // 30 days left
  const soon = accessFor(pass, "2027-03-10");
  assert.equal(soon.warning, 30);
  assert.equal(soon.daysLeft, 21);
});

test("Season Pass: still open on the last day, locked the day after", () => {
  assert.equal(accessFor(pass, "2027-03-31").state, "ending_soon");
  const after = accessFor(pass, "2027-04-01");
  assert.equal(after.state, "locked");
  assert.equal(after.reason, "ended");
});

test("data is kept 90 days, then deletion is due", () => {
  const a = accessFor(pass, "2027-04-01");
  assert.equal(a.keepUntil, "2027-06-29");
  assert.equal(a.deletionDue, false);
  assert.equal(accessFor(pass, "2027-06-29").deletionDue, false);
  assert.equal(accessFor(pass, "2027-06-30").deletionDue, true);
});

test("Platform Owner pause locks any plan, with no deletion date for Unlimited", () => {
  const a = accessFor({ plan: "unlimited", plan_status: "locked" }, "2027-01-01");
  assert.equal(a.state, "locked");
  assert.equal(a.reason, "paused");
  assert.equal(a.deletionDue, false);
});

test("extending the end date reopens a locked Season Pass", () => {
  assert.equal(accessFor({ ...pass, access_ends_on: "2027-06-30" }, "2027-04-01").state, "open");
});

test("Season Pass allows one league and one season; Unlimited has no limit", () => {
  assert.equal(canAdd("season_pass", "leagues", 0), true);
  assert.equal(canAdd("season_pass", "leagues", 1), false);
  assert.equal(canAdd("season_pass", "seasons", 1), false);
  assert.equal(canAdd("season_pass", "tournaments", 0), false);
  assert.equal(canAdd("unlimited", "seasons", 50), true);
});
