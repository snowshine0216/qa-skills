// The error dialog's OK in the page (round 2, owner decision a): records every OK press on a server or engine error
// dialog in sessionStorage (it survives a reload or a route change in the same tab), marks a press that navigated
// away (okRules.ts markPath), and offers the OK button as a target. The decision itself is okRules.ts errorOkAllowed.
// Selectors: the D6 error dialogs (page.ts errorDialogs, JUSTIFIED); the OK button is a button or role=button whose
// text is "OK" inside one (replay-page.mjs errorOkPoint, pressed in 3 of 3 C3 replays on 2026-11-25).
import { extract, getFingerprint, type Fingerprint } from "@antithesishq/bombadil/browser";
import { OK_READING_MS } from "./config.ts";
import { afterOkPhase, markPath, pressedOk, type AfterOk, type OkPress } from "./okRules.ts";
import { centreOf, errorDialogs, safely, textOf, type Pt } from "./page.ts";

const KEY = "__t33OkPresses";
// sinceMs: time since the last OK press (null before any).
export type OkState = { presses: OkPress[]; phase: AfterOk; sinceMs: number | null; target: { fingerprint: Fingerprint; point: Pt } | null };

const read = (w: Window): OkPress[] => safely<OkPress[]>([], () => JSON.parse(w.sessionStorage.getItem(KEY) || "[]"));
const write = (w: Window, presses: OkPress[]) => safely(undefined, () => w.sessionStorage.setItem(KEY, JSON.stringify(presses)));

const okButtons = (d: Document): HTMLElement[] =>
  errorDialogs(d).flatMap((n) => Array.from(n.querySelectorAll("button, [role=button]")) as HTMLElement[])
    .filter((b) => /^ok$/i.test(textOf(b)) && b.offsetParent !== null);

// Capture phase, once per document: a click inside an error dialog's OK. Leaving is judged on the next state's path
// (okRules.ts markPath), not on an unload: a Reload of the same editor URL is not leaving.
// The last title-bar Close press (role=button "Close", y < 45) is kept too: its route change is not the OK's.
const CLOSED_KEY = "__t33ClosedAt";
const titleClose = (el: HTMLElement) => {
  const b = el.closest("[role=button], button");
  return b !== null && (b.getAttribute("aria-label") || "").trim() === "Close" && b.getBoundingClientRect().top < 45;
};
const closedAt = (w: Window): number => safely(0, () => Number(w.sessionStorage.getItem(CLOSED_KEY) || 0));
const install = (d: Document, w: Window) => d.addEventListener("click", (ev) => {
  const el = ev.target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return;
  if (okButtons(d).some((b) => b.contains(el))) write(w, pressedOk(read(w), Date.now(), w.location.pathname));
  else if (titleClose(el)) safely(undefined, () => w.sessionStorage.setItem(CLOSED_KEY, String(Date.now())));
}, true);

export const okState = extract((s) => safely<OkState>({ presses: [], phase: "none", sinceMs: null, target: null }, () => {
  const w = s.window as unknown as Window & { __t33OkInstalled?: boolean };
  if (!w.__t33OkInstalled) { install(s.document, s.window); w.__t33OkInstalled = true; }
  const now = Date.now();
  const presses = markPath(read(s.window), s.window.location.pathname, now, closedAt(s.window));
  write(s.window, presses);
  const ok = okButtons(s.document)[0];
  const point = ok ? centreOf(s.window, ok) : null;
  const last = presses[presses.length - 1];
  return { presses, phase: afterOkPhase(presses, now, OK_READING_MS), sinceMs: last ? now - last.at : null, target: ok && point ? { fingerprint: getFingerprint(ok), point } : null };
}));
