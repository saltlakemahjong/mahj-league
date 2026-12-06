"use client";

// Keeps auto-refresh from ever interrupting an action, on every screen (mounted once in app/layout.tsx).
//
// 1. Counts actions still waiting for the server (every button's action is a Next.js
//    server action request, sent with a "next-action" header).
// 2. Remembers the last click, tap or key press (refresh waits 5 seconds after it).
// 3. Puts the button that started an action in a working state ("Building…", "Saving…")
//    and stops its form being sent a second time until the action comes back.
// Refresh timers ask refreshMustWaitNow() (see typing.ts); the rules are in lib/refresh-guard.ts.

import { useEffect } from "react";
import { busyLabel, isActionRequest, refreshMustWait } from "@/lib/refresh-guard";
import { isTyping } from "./typing";

let pendingActions = 0;
let lastTouchAt = 0;
let installed = false;
const busyForms = new Set<HTMLFormElement>();

export function refreshMustWaitNow(): boolean {
  return refreshMustWait({ pendingActions, lastTouchAt, typing: isTyping() }, Date.now());
}

function headersOf(input: RequestInfo | URL, init?: RequestInit): unknown {
  if (init?.headers) return init.headers;
  return typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined;
}

function markBusy(btn: HTMLButtonElement) {
  btn.dataset.busyWasDisabled = btn.disabled ? "1" : "0";
  btn.style.setProperty("--busy-fg", getComputedStyle(btn).color);
  btn.dataset.busyLabel = btn.dataset.busy || busyLabel(btn.textContent ?? "");
  btn.classList.add("is-busy");
  btn.disabled = true;
  btn.setAttribute("aria-busy", "true");
}

function clearBusy() {
  busyForms.clear();
  document.querySelectorAll<HTMLButtonElement>("button.is-busy").forEach((btn) => {
    btn.classList.remove("is-busy");
    btn.disabled = btn.dataset.busyWasDisabled === "1";
    btn.removeAttribute("aria-busy");
    btn.style.removeProperty("--busy-fg");
    delete btn.dataset.busyWasDisabled;
    delete btn.dataset.busyLabel;
  });
}

function install() {
  if (installed) return;
  installed = true;

  // 1. Count actions in flight. Done only when the whole reply has been read.
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!isActionRequest(headersOf(input, init))) return realFetch(input, init);
    pendingActions++;
    const done = () => { pendingActions = Math.max(0, pendingActions - 1); if (pendingActions === 0) clearBusy(); };
    try {
      const res = await realFetch(input, init);
      res.clone().arrayBuffer().then(done, done);
      return res;
    } catch (e) {
      done();
      throw e;
    }
  };

  // 2. Any click, tap or key press: refresh waits 5 seconds.
  const touch = () => { lastTouchAt = Date.now(); };
  document.addEventListener("pointerdown", touch, true);
  document.addEventListener("keydown", touch, true);

  // 3. Working state, and no second send while the first is running.
  // Capture phase on document runs before React's own submit handling.
  document.addEventListener("submit", (e) => {
    const form = e.target as HTMLFormElement;
    if (busyForms.has(form)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    // A plain search form (GET) just changes the address: nothing to guard.
    if ((form.getAttribute("method") ?? "").toLowerCase() === "get" || form.getAttribute("role") === "search") return;
    busyForms.add(form);
    touch();
    const btn = (e as SubmitEvent).submitter;
    // After React has read the button's name and value.
    setTimeout(() => { if (btn instanceof HTMLButtonElement && busyForms.has(form)) markBusy(btn); }, 0);
    // A form handled entirely on the phone (no server action) never sends a request: un-busy it.
    setTimeout(() => { if (pendingActions === 0) clearBusy(); }, 1500);
  }, true);
}

export function ActionGuard() {
  useEffect(install, []);
  return null;
}
