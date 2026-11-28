import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, contrastWarnings, isHex } from "./contrast.ts";

const SLMC = { primary: "#4E6148", secondary: "#5E6C8F", accent: "#1C2333", background: "#F7F5EE", text: "#1C2333", alert: "#8A2E2E" };

test("contrast ratio: black on white is 21, same color is 1", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff")), 21);
  assert.equal(contrastRatio("#4E6148", "#4E6148"), 1);
});

test("SLMC colors are all easy to read", () => {
  assert.deepEqual(contrastWarnings(SLMC), []);
});

test("a pale primary warns about white button text", () => {
  const w = contrastWarnings({ ...SLMC, primary: "#F2D16B" });
  assert.ok(w.some((x) => x.where.startsWith("White button text")));
  assert.ok(w.every((x) => x.ratio < 4.5));
});

test("text the same shade as the background is the worst warning", () => {
  const w = contrastWarnings({ ...SLMC, text: "#EEEEEE" });
  assert.equal(w[0].where, "Main text on the page background");
});

test("half-typed colors are skipped, not crashed on", () => {
  assert.equal(isHex("#12"), false);
  assert.deepEqual(contrastWarnings({ ...SLMC, text: "#12" }), []);
});
