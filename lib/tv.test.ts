import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseNight } from "./tv.ts";

const a = { id: "a" }, b = { id: "b" };

test("one open night is shown straight away", () => {
  assert.deepEqual(chooseNight([a]), { kind: "show", night: a });
});

test("several open nights: the TV asks which league", () => {
  assert.deepEqual(chooseNight([a, b]), { kind: "pick", nights: [a, b] });
});

test("a picked night stays on the TV while it is open", () => {
  assert.deepEqual(chooseNight([a, b], "b"), { kind: "show", night: b });
});

test("a picked night that has closed falls back to what is open now", () => {
  assert.deepEqual(chooseNight([a], "old"), { kind: "show", night: a });
  assert.deepEqual(chooseNight([], "old"), { kind: "none" });
});

test("nothing open: the TV waits", () => {
  assert.deepEqual(chooseNight([]), { kind: "none" });
});
