import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseLeagueSession } from "./tv.ts";

const a = { id: "a" }, b = { id: "b" };

test("one open session is shown straight away", () => {
  assert.deepEqual(chooseLeagueSession([a]), { kind: "show", leagueSession: a });
});

test("several open sessions: the TV asks which league", () => {
  assert.deepEqual(chooseLeagueSession([a, b]), { kind: "pick", leagueSessions: [a, b] });
});

test("a picked session stays on the TV while it is open", () => {
  assert.deepEqual(chooseLeagueSession([a, b], "b"), { kind: "show", leagueSession: b });
});

test("a picked session that has closed falls back to what is open now", () => {
  assert.deepEqual(chooseLeagueSession([a], "old"), { kind: "show", leagueSession: a });
  assert.deepEqual(chooseLeagueSession([], "old"), { kind: "none" });
});

test("nothing open: the TV waits", () => {
  assert.deepEqual(chooseLeagueSession([]), { kind: "none" });
});
