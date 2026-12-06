// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { busyLabel, isActionRequest, refreshMustWait } from "./refresh-guard.ts";

const idle = { pendingActions: 0, lastTouchAt: 0, typing: false };

test("refresh waits while an action is running", () => {
  assert.equal(refreshMustWait(idle, 100_000), false);
  assert.equal(refreshMustWait({ ...idle, pendingActions: 1 }, 100_000), true);
});

test("refresh waits 5 seconds after a click or tap", () => {
  assert.equal(refreshMustWait({ ...idle, lastTouchAt: 100_000 }, 100_000), true);
  assert.equal(refreshMustWait({ ...idle, lastTouchAt: 100_000 }, 104_999), true);
  assert.equal(refreshMustWait({ ...idle, lastTouchAt: 100_000 }, 105_000), false);
});

test("refresh waits while typing (earlier rule kept)", () => {
  assert.equal(refreshMustWait({ ...idle, typing: true }, 100_000), true);
});

test("server action requests are recognised by their header", () => {
  assert.equal(isActionRequest({ "Next-Action": "abc" }), true);
  assert.equal(isActionRequest({ "next-action": "abc", Accept: "x" }), true);
  assert.equal(isActionRequest([["next-action", "abc"]]), true);
  assert.equal(isActionRequest(new Headers({ "Next-Action": "abc" })), true);
  assert.equal(isActionRequest({ Accept: "text/x-component" }), false);
  assert.equal(isActionRequest(undefined), false);
});

test("busy buttons say what they're doing", () => {
  assert.equal(busyLabel("Start Round 1: make tables"), "Building…");
  assert.equal(busyLabel("Regenerate"), "Building…");
  assert.equal(busyLabel("Build anyway"), "Building…");
  assert.equal(busyLabel("Start round"), "Starting…");
  assert.equal(busyLabel("Call time"), "Calling time…");
  assert.equal(busyLabel("Yes, call time"), "Calling time…");
  assert.equal(busyLabel("Start timer"), "Starting…");
  assert.equal(busyLabel("Undo call time"), "Undoing…");
  assert.equal(busyLabel("+5 min"), "Adding time…");
  assert.equal(busyLabel("Save changes"), "Saving…");
  assert.equal(busyLabel("↑ Move up"), "Working…");
  assert.equal(busyLabel("Show tables on phones"), "Posting…");
});
