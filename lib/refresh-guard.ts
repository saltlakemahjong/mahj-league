// When is it safe to re-read a screen? Pure rules, no browser, so they can be
// tested on their own (lib/refresh-guard.test.ts). Used by app/components/action-guard.tsx.
//
// A refresh waits while:
// - any action (a button's request to the server) hasn't come back yet,
// - the person clicked or tapped anything in the last 5 seconds,
// - a text box, dropdown or text area has focus.
// A skipped refresh runs as soon as none of these is true.

export const QUIET_AFTER_TAP_MS = 5000;
/** How often a waiting refresh checks whether it's safe yet. */
export const RETRY_MS = 500;

export type GuardState = { pendingActions: number; lastTouchAt: number; typing: boolean };

export function refreshMustWait(s: GuardState, now: number): boolean {
  return s.pendingActions > 0 || now - s.lastTouchAt < QUIET_AFTER_TAP_MS || s.typing;
}

/** True when this request is a Next.js server action (a button's action). */
export function isActionRequest(headers: unknown): boolean {
  if (!headers) return false;
  if (typeof Headers !== "undefined" && headers instanceof Headers) return headers.has("next-action");
  if (Array.isArray(headers)) return headers.some(([k]) => String(k).toLowerCase() === "next-action");
  return Object.keys(headers as object).some((k) => k.toLowerCase() === "next-action");
}

// What a busy button says while its action runs. A button can set its own with data-busy="...".
const BUSY: [RegExp, string][] = [
  [/^(start round \d|regenerate|build anyway|build)/i, "Building…"],
  [/^start/i, "Starting…"],
  [/^(yes, )?call time/i, "Calling time…"],
  [/^undo/i, "Undoing…"],
  [/^pause/i, "Pausing…"],
  [/^resume/i, "Resuming…"],
  [/^\+\s?\d+\s?min/i, "Adding time…"],
  [/^(save|reset)/i, "Saving…"],
  [/^(remove|delete)/i, "Removing…"],
  [/^import/i, "Importing…"],
  [/^(show tables|post)/i, "Posting…"],
  [/^(submit|send|confirm|looks right)/i, "Sending…"],
  [/^(check in|i'm here|running late|mark)/i, "Saving…"],
  [/^(add|use|approve|book)/i, "Saving…"],
  [/^(decline|cancel)/i, "Cancelling…"],
  [/^sign in/i, "Signing in…"],
  [/^sign out/i, "Signing out…"],
];

export function busyLabel(buttonText: string): string {
  const t = buttonText.replace(/^[^\p{L}\p{N}+]+/u, "").trim();
  return BUSY.find(([re]) => re.test(t))?.[1] ?? "Working…";
}
